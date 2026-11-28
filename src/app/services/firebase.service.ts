import { Injectable, inject, Injector, runInInjectionContext, } from '@angular/core';
import { Auth, signInWithEmailAndPassword, createUserWithEmailAndPassword, onAuthStateChanged, } from '@angular/fire/auth';
import { Firestore, doc, setDoc, getDoc, updateDoc, deleteDoc, collection, addDoc, serverTimestamp, getDocs, runTransaction, query, where, writeBatch, } from '@angular/fire/firestore';
import { CubeCatalogItem, CubeRarityInfo, UserCube, CubeOpenResult, CubeOpenResponse, CubeConfig, CubeStoreItem, CubeCollectionInfo, CubeFreeItem, } from 'src/app/core/models/cube.model';
import { getLocalTodayString, isPastDate } from '../core/utils/date.utils';

@Injectable({
  providedIn: 'root',
})
export class FirebaseService {
  private auth = inject(Auth);
  private firestore = inject(Firestore);
  private injector = inject(Injector);

    // Mecânicas de conta de usuário
  async register( nome: string, username: string, nascimento: string, email: string, senha: string,) {
    return runInInjectionContext(this.injector, async () => {
      const usernameNormalizado = username.trim().toLowerCase();

      const usernamesRef = collection(this.firestore, 'usernames');
      const usernameQuery = query(
        usernamesRef,
        where('username', '==', usernameNormalizado),
      );

      const usernameSnap = await getDocs(usernameQuery);

      if (!usernameSnap.empty) {
        throw { code: 'username-already-in-use' };
      }

      const userCredential = await createUserWithEmailAndPassword(
        this.auth,
        email,
        senha,
      );

      const user = userCredential.user;
      const batch = writeBatch(this.firestore);

      batch.set(doc(this.firestore, 'users', user.uid), {
        uid: user.uid,
        nome: nome.trim(),
        username: usernameNormalizado,
        nascimento,
        email,
        primeiroAcesso: true,
        arestas: 0,
        cuboEquipado: 'pet_cubo',
      });

      batch.set(doc(this.firestore, 'usernames', user.uid), {
        uid: user.uid,
        username: usernameNormalizado,
        email,
      });
      
      // da cubo do pet de graça para user

      const cuboRef = doc(
        this.firestore,
        `users/${user.uid}/cubos/pet_cubo`
      );

      batch.set(cuboRef, {
        quantidade: 1,
        xpAtual: 0,
        nivel: 1,
        obtidoEm: serverTimestamp(),
        ultimoResgateEm: null
      }); 

      await batch.commit();

      return user;
    });
  }

  async login( identificador: string, senha: string ) {
    return runInInjectionContext(this.injector, async () => {
      let email = identificador.trim();

      if (!email.includes('@')) {
        const usernameNormalizado = email.toLowerCase();

        const usernamesRef = collection(this.firestore, 'usernames');
        const usernameQuery = query(
          usernamesRef,
          where('username', '==', usernameNormalizado),
        );

        const usernameSnap = await getDocs(usernameQuery);

        if (usernameSnap.empty) {
          throw { code: 'username-not-found' };
        }

        email = usernameSnap.docs[0].data()['email'];
      }

      return signInWithEmailAndPassword(this.auth, email, senha);
    });
  }

  async usernameDisponivel( username: string, uidAtual?: string, ): Promise<boolean> {
    return runInInjectionContext(this.injector, async () => {
      const usernameNormalizado = username.trim().toLowerCase();

      if (!usernameNormalizado) return false;

      const usernamesRef = collection(this.firestore, 'usernames');
      const usernameQuery = query(
        usernamesRef,
        where('username', '==', usernameNormalizado),
      );

      const snap = await getDocs(usernameQuery);

      // Na edição, o próprio username atual não conta como ocupado.
      return !snap.docs.some((d) => d.id !== uidAtual);
    });
  }

  async primeiroAcesso(uid: string): Promise<boolean> {
    return runInInjectionContext(this.injector, async () => {
      const snap = await getDoc(doc(this.firestore, 'users', uid));
      return snap.exists() ? snap.data()['primeiroAcesso'] : false;
    });
  }

  async tutorialVisto(uid: string): Promise<void> {
    return runInInjectionContext(this.injector, async () => {
      await updateDoc(doc(this.firestore, 'users', uid), {
        primeiroAcesso: false,
      });
    });
  }

  async buscarPerfil(uid: string): Promise<any> {
    return runInInjectionContext(this.injector, async () => {
      const snap = await getDoc(doc(this.firestore, 'users', uid));
      return snap.exists() ? snap.data() : null;
    });
  }

  async atualizarPerfil( uid: string, dados:{nome: string; username: string; nascimento: string;}, ): Promise<void> {
    return runInInjectionContext(this.injector, async () => {
      const usernameNormalizado = dados.username.trim().toLowerCase();

      const disponivel = await this.usernameDisponivel(
        usernameNormalizado,
        uid,
      );

      if (!disponivel) {
        throw { code: 'username-already-in-use' };
      }

      const batch = writeBatch(this.firestore);

      batch.set(
        doc(this.firestore, 'users', uid),
        {
          nome: dados.nome.trim(),
          username: usernameNormalizado,
          nascimento: dados.nascimento,
        },
        { merge: true },
      );

      batch.set(
        doc(this.firestore, 'usernames', uid),
        {
          uid,
          username: usernameNormalizado,
        },
        { merge: true },
      );

      await batch.commit();
    });
  }

  //Mecânicas de Task
  async buscarTasks(uid: string): Promise<any[]> {
    return runInInjectionContext(this.injector, async () => {
      const tasksRef = collection(this.firestore, 'users', uid, 'tasks');
      const snap = await getDocs(tasksRef);
      const todasTasks: any[] = snap.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));

      const tasksExpiradasConcluidas = todasTasks.filter(
        (task) => task.status === 'concluida' && isPastDate(task.prazo),
      );

      if (tasksExpiradasConcluidas.length > 0) {
        await Promise.all(
          tasksExpiradasConcluidas.map((task) => this.deleteTask(uid, task.id)),
        );
      }

      return todasTasks.filter(
        (task) => !(task.status === 'concluida' && isPastDate(task.prazo)),
      );
    });
  }

  async criarTask(
    uid: string,
    task: {
      titulo: string;
      descricao: string;
      categoriaId: string;
      prazo: string;
      prioridade: string;
      dificuldade: string;
      arestas: number;
    },
  ) {
    return runInInjectionContext(this.injector, async () => {
      const taskRef = collection(this.firestore, 'users', uid, 'tasks');
      await addDoc(taskRef, {
        ...task,
        status: 'pendente',
        recompensaPaga: false,
        criadaEm: serverTimestamp(),
      });
    });
  }

  async concluirTask(
    uid: string,
    taskId: string,
  ): Promise<{ arestasRecebidas: number; recompensaPaga: boolean }> {
    return runInInjectionContext(this.injector, async () => {
      const taskRef = doc(this.firestore, 'users', uid, 'tasks', taskId);
      const taskSnap = await getDoc(taskRef);

      if (!taskSnap.exists()) {
        throw new Error('Tarefa não encontrada.');
      }

      const taskData = taskSnap.data();
      const recompensaJaPaga =
        taskData['recompensaPaga'] || isPastDate(taskData['prazo']) === true;

      const arestasMap: Record<string, number> = {
        Tranquila: 6,
        Média: 9,
        Difícil: 12,
      };

      const arestasTask =
        taskData['arestas'] ??
        (taskData['dificuldade']
          ? (arestasMap[taskData['dificuldade']] ?? 0)
          : 0);

      let arestasRecebidas = 0;

      if (!recompensaJaPaga) {
        arestasRecebidas = arestasTask;

        if (arestasRecebidas > 0) {
          const userRef = doc(this.firestore, 'users', uid);
          const userSnap = await getDoc(userRef);
          const arestasAtuais = userSnap.exists()
            ? (userSnap.data()['arestas'] ?? 0)
            : 0;

          await setDoc(
            userRef,
            { arestas: arestasAtuais + arestasRecebidas },
            { merge: true },
          );
        }

        await updateDoc(taskRef, {
          status: 'concluida',
          recompensaPaga: true,
        });
      } else {
        await updateDoc(taskRef, {
          status: 'concluida',
        });
      }

      return {
        arestasRecebidas,
        recompensaPaga: true,
      };
    });
  }

  async desconcluirTask(uid: string, taskId: string): Promise<void> {
    return runInInjectionContext(this.injector, async () => {
      const taskRef = doc(this.firestore, 'users', uid, 'tasks', taskId);
      const taskSnap = await getDoc(taskRef);

      if (!taskSnap.exists()) {
        throw new Error('Tarefa não encontrada.');
      }

      await updateDoc(taskRef, {
        status: 'pendente',
      });
    });
  }

  async deleteTask(uid: string, taskId: string): Promise<void> {
    return runInInjectionContext(this.injector, async () => {
      const taskRef = doc(this.firestore, 'users', uid, 'tasks', taskId);
      await deleteDoc(taskRef);
    });
  }

  //Mecânicas de categorias
  async buscarCategorias(uid: string): Promise<any[]> {
    return runInInjectionContext(this.injector, async () => {
      const categoriasRef = collection(
        this.firestore,
        'users',
        uid,
        'categories',
      );
      const snap = await getDocs(categoriasRef);
      const cats = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      return cats.sort((a: any, b: any) => (a.ordem ?? 999) - (b.ordem ?? 999));
    });
  }

  async criarCategoriasDefault(uid: string): Promise<void> {
    return runInInjectionContext(this.injector, async () => {
      const categoriasRef = collection(
        this.firestore,
        'users',
        uid,
        'categories',
      );
      const snap = await getDocs(categoriasRef);
      const nomesExistentes = snap.docs.map((d) => d.data()['name']);

      if (!nomesExistentes.includes('Estudos')) {
        await addDoc(categoriasRef, {
          name: 'Estudos',
          descricao: '',
          icon: 'book-outline',
          colorHue: 288,
          ordem: 0,
          criadaEm: serverTimestamp(),
        });
      }
      if (!nomesExistentes.includes('Saúde')) {
        await addDoc(categoriasRef, {
          name: 'Saúde',
          descricao: '',
          icon: 'pulse-outline',
          colorHue: 220,
          ordem: 1,
          criadaEm: serverTimestamp(),
        });
      }
    });
  }

  async criarCategoria(
    uid: string,
    categoria: {
      name: string;
      descricao: string;
      icon: string;
      colorHue: number;
    },
  ) {
    return runInInjectionContext(this.injector, async () => {
      const categoriaRef = collection(
        this.firestore,
        'users',
        uid,
        'categories',
      );
      const snap = await getDocs(categoriaRef);
      const ordem = snap.size;

      await addDoc(categoriaRef, {
        ...categoria,
        ordem,
        criadaEm: serverTimestamp(),
      });
    });
  }

  async atualizarOrdemCategorias(
    uid: string,
    categorias: any[],
  ): Promise<void> {
    return runInInjectionContext(this.injector, async () => {
      const promises = categorias.map((cat, index) =>
        updateDoc(doc(this.firestore, 'users', uid, 'categories', cat.id), {
          ordem: index,
        }),
      );
      await Promise.all(promises);
    });
  }

  // Atualização genérica de dados do usuário
  async atualizarUsuario(uid: string, dados: Partial<any>): Promise<void> {
    return runInInjectionContext(this.injector, async () => {
      await setDoc(doc(this.firestore, 'users', uid), dados, { merge: true });
    });
  }

  // Mecânica de Recompensa Diária
  async resgatarRecompensaDiaria(
    uid: string,
    arestasGanhas: number = 12,
  ): Promise<void> {
    return runInInjectionContext(this.injector, async () => {
      const hoje = getLocalTodayString();
      const userRef = doc(this.firestore, 'users', uid);
      const snap = await getDoc(userRef);
      const arestasAtuais = snap.exists() ? (snap.data()['arestas'] ?? 0) : 0;
      await setDoc(
        userRef,
        {
          dailyReward: true,
          lastDailyRewardDate: hoje,
          arestas: arestasAtuais + arestasGanhas,
        },
        { merge: true },
      );
    });
  }

  // Mecânica de Hábitos
  async buscarHabitos(uid: string): Promise<any[]> {
    return runInInjectionContext(this.injector, async () => {
      const habitosRef = collection(this.firestore, 'users', uid, 'habits');
      const snap = await getDocs(habitosRef);
      const habits = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      return habits.sort(
        (a: any, b: any) => (a.ordem ?? 999) - (b.ordem ?? 999),
      );
    });
  }

  async criarHabito(
    uid: string,
    habito: {
      title: string;
      color: string;
      lightColor: string;
      type: string;
      frequency: string;
      customDays?: number[];
      completionType: string;
      completionTarget: string | number | undefined;
      notificationEnabled: boolean;
      notificationTime?: string;
      createdAt: string;
      checkIns: string[];
    },
  ): Promise<string> {
    return runInInjectionContext(this.injector, async () => {
      const habitRef = collection(this.firestore, 'users', uid, 'habits');
      const docRef = await addDoc(habitRef, {
        ...habito,
        currentStreak: 0,
        record: 0,
        progressPercentage: 0,
        concluido: false,
        recompensasPagas: [],
      });
      return docRef.id;
    });
  }

  async atualizarHabito(
    uid: string,
    habitId: string,
    dados: Record<string, any>,
  ): Promise<void> {
    return runInInjectionContext(this.injector, async () => {
      const habitRef = doc(this.firestore, 'users', uid, 'habits', habitId);
      await updateDoc(habitRef, dados);
    });
  }

  async deletarHabito(uid: string, habitId: string): Promise<void> {
    return runInInjectionContext(this.injector, async () => {
      const habitRef = doc(this.firestore, 'users', uid, 'habits', habitId);
      await deleteDoc(habitRef);
    });
  }

  async checkInHabito(
    uid: string,
    habitId: string,
    dadosCheckIn: {
      dataCheckIn: string;
      checkIns: string[];
      streak: number;
      record: number;
      progressPercentage: number;
      concluido: boolean;
    },
  ): Promise<{ arestasRecebidas: number; recompensaPaga: boolean }> {
    return runInInjectionContext(this.injector, async () => {
      const hoje = getLocalTodayString();
      if (dadosCheckIn.dataCheckIn !== hoje) {
        throw new Error(
          'O check-in só pode ser realizado nos hábitos do dia de hoje.',
        );
      }

      const habitRef = doc(this.firestore, 'users', uid, 'habits', habitId);
      const habitSnap = await getDoc(habitRef);

      if (!habitSnap.exists()) {
        throw new Error('Hábito não encontrado.');
      }

      const habitData = habitSnap.data();
      const recompensasPagas: string[] = Array.isArray(
        habitData['recompensasPagas'],
      )
        ? [...habitData['recompensasPagas']]
        : [];

      const recompensaJaPagaHoje = recompensasPagas.includes(hoje);
      let arestasRecebidas = 0;

      if (!recompensaJaPagaHoje) {
        const streakValido = Math.max(1, dadosCheckIn.streak);
        arestasRecebidas = Math.min(5, 1 * streakValido);
        recompensasPagas.push(hoje);

        if (arestasRecebidas > 0) {
          const userRef = doc(this.firestore, 'users', uid);
          const userSnap = await getDoc(userRef);
          const arestasAtuais = userSnap.exists()
            ? (userSnap.data()['arestas'] ?? 0)
            : 0;

          await setDoc(
            userRef,
            { arestas: arestasAtuais + arestasRecebidas },
            { merge: true },
          );
        }
      }

      await updateDoc(habitRef, {
        checkIns: dadosCheckIn.checkIns,
        currentStreak: dadosCheckIn.streak,
        record: dadosCheckIn.record,
        progressPercentage: dadosCheckIn.progressPercentage,
        concluido: dadosCheckIn.concluido,
        recompensasPagas,
      });

      return {
        arestasRecebidas,
        recompensaPaga: !recompensaJaPagaHoje,
      };
    });
  }

  // Mecânica de Cubos

  // Espera o Firebase restaurar a sessão (evita redirect indevido no refresh)
  async aguardarUsuario(): Promise<string | null> {
    return runInInjectionContext(this.injector, () => {
      return new Promise<string | null>((resolve) => {
        const unsub = onAuthStateChanged(this.auth, (user) => {
          unsub();
          resolve(user?.uid ?? null);
        });
      });
    });
  }

  // cubes/catalogo/cube_catalog/{cuboId}
  async buscarCatalogoCubos(): Promise<CubeCatalogItem[]> {
    return runInInjectionContext(this.injector, async () => {
      const ref = collection(this.firestore, 'cubes', 'catalogo', 'cube_catalog');
      const snap = await getDocs(ref);
      return snap.docs.map((d) => ({ ...d.data(), id: d.id }) as CubeCatalogItem);
    });
  }

  // cubes/catalogo/rarity/{raridadeId}
  async buscarRaridadesCubos(): Promise<CubeRarityInfo[]> {
    return runInInjectionContext(this.injector, async () => {
      const ref = collection(this.firestore, 'cubes', 'catalogo', 'rarity');
      const snap = await getDocs(ref);
      return snap.docs.map((d) => ({ ...d.data(), id: d.id }) as CubeRarityInfo);
    });
  }

  // Timestamp do Firestore (ou string ISO / número) -> milissegundos; null se vazio ou inválido
  private paraMs(v: any): number | null {
    if (v === null || v === undefined) return null;
    if (typeof v.toMillis === 'function') return v.toMillis();
    if (typeof v === 'number') return v;
    const ms = Date.parse(v);
    return isNaN(ms) ? null : ms;
  }

  // cubes/catalogo/collections/{categoriaId}: nome, ordem, tipo (normal/evento/oculto) e datas do evento
  async buscarColecoesCubos(): Promise<CubeCollectionInfo[]> {
    return runInInjectionContext(this.injector, async () => {
      const ref = collection(this.firestore, 'cubes', 'catalogo', 'collections');
      const snap = await getDocs(ref);
      return snap.docs
        .map((d) => {
          const x: any = d.data();
          return {
            id: d.id,
            nome: x['nome'] ?? d.id,
            ordem: x['ordem'] ?? 999,
            tipo: x['tipo'] ?? 'normal',
            inicio: this.paraMs(x['inicio']),
            fim: this.paraMs(x['fim']),
            ativo: x['ativo'] !== false,
          } as CubeCollectionInfo;
        })
        .sort((a, b) => a.ordem - b.ordem);
    });
  }

  // users/{uid}/cubos/{cuboId}
  async buscarCubosDoUsuario(uid: string): Promise<UserCube[]> {
    return runInInjectionContext(this.injector, async () => {
      const ref = collection(this.firestore, 'users', uid, 'cubos');
      const snap = await getDocs(ref);
      return snap.docs.map((d) => {
        const x: any = d.data();
        return {
          cuboId: d.id,
          quantidade: x['quantidade'] ?? 1,
          xpAtual: x['xpAtual'] ?? 0,
          nivel: x['nivel'] ?? 1,
          obtidoEm: x['obtidoEm'] ?? '',
          ultimoResgateEm: this.paraMs(x['ultimoResgateEm']),
        } as UserCube;
      });
    });
  }

  // users/{uid}.arestas
  // Se o usuário não tiver o campo (conta antiga), ele é criado com 0
  async buscarArestas(uid: string): Promise<number> {
    return runInInjectionContext(this.injector, async () => {
      const ref = doc(this.firestore, 'users', uid);
      const snap = await getDoc(ref);
      if (!snap.exists()) return 0;

      const arestas = snap.data()['arestas'];
      if (typeof arestas !== 'number') {
        await updateDoc(ref, { arestas: 0 });
        return 0;
      }
      return arestas;
    });
  }

  // cubes/catalogo: roletaAtiva, atualizadoEm
  async buscarConfigCubos(): Promise<CubeConfig> {
    return runInInjectionContext(this.injector, async () => {
      const snap = await getDoc(doc(this.firestore, 'cubes', 'catalogo'));
      const d: any = snap.exists() ? snap.data() : {};
      return {
        atualizadoEm: d['atualizadoEm'] ?? '',
        roletaAtiva: d['roletaAtiva'] ?? true,
      };
    });
  }


  async desfazerCheckInHabito(
    uid: string,
    habitId: string,
    dadosCheckIn: {
      dataCheckIn: string;
      checkIns: string[];
      streak: number;
      record: number;
      progressPercentage: number;
      concluido: boolean;
    },
  ): Promise<void> {
    return runInInjectionContext(this.injector, async () => {
      const hoje = getLocalTodayString();
      if (dadosCheckIn.dataCheckIn !== hoje) {
        throw new Error(
          'O check-in só pode ser alterado nos hábitos do dia de hoje.',
        );
      }

      const habitRef = doc(this.firestore, 'users', uid, 'habits', habitId);
      const habitSnap = await getDoc(habitRef);

      if (!habitSnap.exists()) {
        throw new Error('Hábito não encontrado.');
      }

      await updateDoc(habitRef, {
        checkIns: dadosCheckIn.checkIns,
        currentStreak: dadosCheckIn.streak,
        record: dadosCheckIn.record,
        progressPercentage: dadosCheckIn.progressPercentage,
        concluido: dadosCheckIn.concluido,
      });
    });
  }

  // cubes/catalogo/store/{itemId}: caixas (roleta) e cubos grátis, separados
  async buscarLoja(): Promise<{ caixas: CubeStoreItem[]; gratis: CubeFreeItem[] }> {
    return runInInjectionContext(this.injector, async () => {
      const ref = collection(this.firestore, 'cubes', 'catalogo', 'store');
      const snap = await getDocs(ref);
      const itens: any[] = snap.docs.map((d) => ({ ...d.data(), id: d.id }));

      const caixas = itens
        .filter((i) => i.tipo === 'caixa')
        .sort((a, b) => (a.ordem ?? 999) - (b.ordem ?? 999)) as CubeStoreItem[];

      const gratis: CubeFreeItem[] = itens
        .filter((i) => i.tipo === 'cubo_gratis')
        .map((i) => ({
          id: i.id,
          cuboId: i.cuboId,
          inicio: this.paraMs(i.inicio),
          fim: this.paraMs(i.fim),
          ativo: i.ativo !== false,
        }));

      return { caixas, gratis };
    });
  }

  // Próximo estado de um cubo do usuário ao receber uma cópia: a primeira cria o registro;
  // cada repetição soma +100 de XP e, ao chegar em 1000, sobe de nível.
  private proximoEstadoCubo(atual: any, agoraISO: string) {
    if (!atual) {
      const novo: any = { quantidade: 1, xpAtual: 0, nivel: 1, obtidoEm: agoraISO };
      return { novo, repetido: false, subiuNivel: false };
    }
    const novo: any = { ...atual, quantidade: atual.quantidade + 1, xpAtual: atual.xpAtual + 100 };
    let subiuNivel = false;
    if (novo.xpAtual >= 1000) {
      novo.xpAtual = 0;
      novo.nivel = atual.nivel + 1;
      subiuNivel = true;
    }
    return { novo, repetido: true, subiuNivel };
  }

  private estadoPublico(cuboId: string, e: any): UserCube {
    return {
      cuboId,
      quantidade: e.quantidade,
      xpAtual: e.xpAtual,
      nivel: e.nivel,
      obtidoEm: e.obtidoEm,
      ultimoResgateEm: this.paraMs(e.ultimoResgateEm),
    };
  }

  // Compra uma caixa: o preço e a quantidade vêm da loja (lidos dentro da transação),
  // a roleta é checada na hora, e saldo + cubos são gravados juntos.
  async salvarAberturaCaixa(
    uid: string,
    caixaId: string,
    cuboIds: string[],
  ): Promise<CubeOpenResponse> {
    return runInInjectionContext(this.injector, () => {
      return runTransaction(this.firestore, async (tx) => {
        const configSnap = await tx.get(doc(this.firestore, 'cubes', 'catalogo'));
        if (configSnap.exists() && configSnap.data()['roletaAtiva'] === false) {
          throw { code: 'roleta-desativada' };
        }

        const caixaSnap = await tx.get(doc(this.firestore, 'cubes', 'catalogo', 'store', caixaId));
        if (!caixaSnap.exists()) throw { code: 'caixa-invalida' };
        const caixa = caixaSnap.data();
        if (caixa['tipo'] !== 'caixa' || caixa['quantidade'] !== cuboIds.length) {
          throw { code: 'caixa-invalida' };
        }
        const custo: number = caixa['preco'];

        const userRef = doc(this.firestore, 'users', uid);
        const userSnap = await tx.get(userRef);
        const saldo: number = userSnap.exists() ? (userSnap.data()['arestas'] ?? 0) : 0;
        if (saldo < custo) throw { code: 'saldo-insuficiente' };

        // todas as leituras antes das escritas
        const estados = new Map<string, any>();
        for (const id of new Set(cuboIds)) {
          const snap = await tx.get(doc(this.firestore, 'users', uid, 'cubos', id));
          if (snap.exists()) estados.set(id, snap.data());
        }

        const agora = new Date().toISOString();
        const resultados: CubeOpenResult[] = [];

        for (const id of cuboIds) {
          const { novo, repetido, subiuNivel } = this.proximoEstadoCubo(estados.get(id), agora);
          estados.set(id, novo);
          resultados.push({ cuboId: id, repetido, subiuNivel, estado: this.estadoPublico(id, novo) });
        }

        for (const [id, estado] of estados) {
          tx.set(doc(this.firestore, 'users', uid, 'cubos', id), estado);
        }
        tx.update(userRef, { arestas: saldo - custo });

        return { saldo: saldo - custo, resultados };
      });
    });
  }

  // Resgata um cubo grátis da loja (store/{itemId}, tipo 'cubo_gratis').
  // Vale uma vez por janela: se o último resgate do cubo for anterior ao início do item,
  // o jogador pode resgatar de novo (como repetição). A hora do servidor é conferida
  // pelas regras do Firestore, que comparam request.time com inicio e fim do item.
  async resgatarCuboGratis(uid: string, itemId: string): Promise<CubeOpenResult> {
    return runInInjectionContext(this.injector, () => {
      return runTransaction(this.firestore, async (tx) => {
        const configSnap = await tx.get(doc(this.firestore, 'cubes', 'catalogo'));
        if (configSnap.exists() && configSnap.data()['roletaAtiva'] === false) {
          throw { code: 'roleta-desativada' };
        }

        const itemSnap = await tx.get(doc(this.firestore, 'cubes', 'catalogo', 'store', itemId));
        if (!itemSnap.exists()) throw { code: 'item-indisponivel' };
        const item: any = itemSnap.data();

        const cuboId: string | undefined = item['cuboId'];
        const inicio = this.paraMs(item['inicio']);
        const fim = this.paraMs(item['fim']);
        const agora = Date.now();
        if (
          item['tipo'] !== 'cubo_gratis' || item['ativo'] === false || !cuboId ||
          inicio === null || fim === null || agora < inicio || agora > fim
        ) {
          throw { code: 'item-indisponivel' };
        }

        const cuboRef = doc(this.firestore, 'users', uid, 'cubos', cuboId);
        const cuboSnap = await tx.get(cuboRef);
        const atual = cuboSnap.exists() ? cuboSnap.data() : undefined;

        const ultimo = atual ? this.paraMs(atual['ultimoResgateEm']) : null;
        if (ultimo !== null && ultimo >= inicio) throw { code: 'ja-resgatado' };

        const { novo, repetido, subiuNivel } = this.proximoEstadoCubo(atual, new Date().toISOString());
        tx.set(cuboRef, { ...novo, ultimoResgateEm: serverTimestamp(), ultimoResgateItem: itemId });

        return {
          cuboId,
          repetido,
          subiuNivel,
          estado: { ...this.estadoPublico(cuboId, novo), ultimoResgateEm: agora },
        };
      });
    });
  }

  // Mecânica de Avatar
  async definirAvatar(uid: string, cuboId: string): Promise<void> {
    return runInInjectionContext(this.injector, async () => {
      const meuCubo = await getDoc(
        doc(this.firestore, 'users', uid, 'cubos', cuboId),
      );

      if (!meuCubo.exists()) {
        throw { code: 'cubo-nao-obtido' };
      }

      await updateDoc(doc(this.firestore, 'users', uid), {
        cuboEquipado: cuboId,
      });
    });
  }

  // Imagem de um cubo do catálogo ('' se não existir ou não tiver imagemUrl)
  async buscarImagemCubo(cuboId: string): Promise<string> {
    return runInInjectionContext(this.injector, async () => {
      try {
        const snap = await getDoc(
          doc(this.firestore, 'cubes', 'catalogo', 'cube_catalog', cuboId),
        );
        return snap.exists() ? (snap.data()['imagemUrl'] ?? '') : '';
      } catch {
        return '';
      }
    });
  }

}

