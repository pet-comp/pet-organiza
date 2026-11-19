import { Component, OnDestroy, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule, IonContent } from '@ionic/angular';
import { Router } from '@angular/router';
import { CubeCardComponent } from '../cube-card/cube-card.component';
import { OrganizaButtonComponent } from 'src/app/shared/components/organiza-button/organiza-button.component';
import { FirebaseService } from 'src/app/services/firebase.service';
import {
  Cube,
  CubeCatalogItem,
  CubeCollectionInfo,
  CubeConfig,
  CubeFreeItem,
  CubeOpenResult,
  CubeRarity,
  CubeRarityInfo,
  CubeStoreItem,
  UserCube,
  CUBE_IMG_FALLBACK,
  usarImagemPadrao,
} from 'src/app/core/models/cube.model';

interface UnlockQueueItem {
  cube: Cube;
  repeated: boolean;
  leveledUp: boolean;
  newCollection: boolean;
}

interface CubeGroup {
  id: string;
  nome: string;
  ordem: number;
  tipo: string;
  cubos: Cube[];
  obtidos: number;
  total: number; // 0 = coleção oculta (não entra no total máximo)
}

// Item "Cubo Grátis!" disponível agora, pronto pra exibir
interface CuboGratisView {
  id: string; // id do item na loja
  cubo: Cube;
  restante: string;
}

@Component({
  selector: 'app-cubes-list',
  templateUrl: './cubes-list.page.html',
  styleUrls: ['./cubes-list.page.scss'],
  standalone: true,
  imports: [IonicModule, CommonModule, FormsModule, CubeCardComponent, OrganizaButtonComponent],
})
export class CubesListPage implements OnDestroy {
  @ViewChild(IonContent) content!: IonContent;

  selectedCategory: string = 'todos';
  arestasSaldo: number = 0;
  carregando: boolean = true;
  abrindo: boolean = false;
  resgatando: boolean = false;
  erro: string = '';

  showUnlockCard: boolean = false;
  unlockedCube: Cube | null = null;
  unlockedCubeIsRepeated: boolean = false;
  unlockedCubeLeveledUp: boolean = false;
  unlockedCubeNewCollection: boolean = false;
  unlockedCubeCollectionName: string = '';

  cubes: Cube[] = [];
  raridades: CubeRarityInfo[] = [];
  colecoes: CubeCollectionInfo[] = [];
  caixas: CubeStoreItem[] = [];
  gratis: CubeFreeItem[] = [];
  config: CubeConfig = { atualizadoEm: '', roletaAtiva: true };
  displayQueue: UnlockQueueItem[] = [];

  // Listas derivadas: calculadas em recalcular() (e não em getters) pra manter
  // as referências estáveis e o Angular não recriar o DOM a cada ciclo
  visiveis: Cube[] = [];
  grupos: CubeGroup[] = [];
  itensGratis: CuboGratisView[] = [];
  abas: { id: string; nome: string }[] = [{ id: 'todos', nome: 'Todos' }];
  totalObtidos: number = 0;   // tudo que o jogador tem (inclui coleções ocultas)
  totalContados: number = 0;  // máximo: só coleções normais e de evento
  completo: boolean = false;  // true quando todos os cubos contados foram obtidos

  // último resgate de cada cubo grátis (ms), pra saber se o item já foi pego nesta janela
  private ultimoResgate = new Map<string, number>();
  private relogio?: ReturnType<typeof setInterval>;
  private uid: string = '';

  constructor(
    private router: Router,
    private firebaseService: FirebaseService,
  ) { }

  async ionViewWillEnter() {
    this.content?.scrollToTop(0);
    this.selectedCategory = 'todos';
    this.erro = '';
    await this.carregar();
    this.iniciarRelogio();
  }

  ionViewWillLeave() {
    this.pararRelogio();
  }

  ngOnDestroy() {
    this.pararRelogio();
  }

  // Reavalia janelas de evento e contadores a cada minuto enquanto a tela está aberta
  private iniciarRelogio() {
    this.pararRelogio();
    this.relogio = setInterval(() => this.recalcular(), 60000);
  }

  private pararRelogio() {
    if (this.relogio) {
      clearInterval(this.relogio);
      this.relogio = undefined;
    }
  }

  private async carregar() {
    this.carregando = true;
    try {
      const uid = await this.firebaseService.aguardarUsuario();
      if (!uid) return;
      this.uid = uid;

      const [catalogo, raridades, colecoes, meus, saldo, config, loja] = await Promise.all([
        this.firebaseService.buscarCatalogoCubos(),
        this.firebaseService.buscarRaridadesCubos(),
        this.firebaseService.buscarColecoesCubos(),
        this.firebaseService.buscarCubosDoUsuario(uid),
        this.firebaseService.buscarArestas(uid),
        this.firebaseService.buscarConfigCubos(),
        this.firebaseService.buscarLoja(),
      ]);

      // mais comum primeiro; a raridade dev (peso 0) fica no fim
      this.raridades = raridades.sort((a, b) => (b.peso_common ?? 0) - (a.peso_common ?? 0));
      this.colecoes = colecoes;
      this.arestasSaldo = saldo;
      this.config = config;
      this.caixas = loja.caixas;
      this.gratis = loja.gratis;
      this.ultimoResgate = new Map(
        meus
          .filter((m) => m.ultimoResgateEm !== null && m.ultimoResgateEm !== undefined)
          .map((m) => [m.cuboId, m.ultimoResgateEm as number]),
      );
      this.cubes = this.montarCubos(catalogo, meus);
      this.recalcular();
    } catch (e) {
      this.erro = 'Não foi possível carregar os cubos.';
    } finally {
      this.carregando = false;
    }
  }

  // Junta catálogo + estado do usuário
  private montarCubos(catalogo: CubeCatalogItem[], meus: UserCube[]): Cube[] {
    const meusPorId = new Map(meus.map((m) => [m.cuboId, m]));

    return catalogo.map((item) => {
      const meu = meusPorId.get(item.id);
      return {
        id: item.id,
        name: item.nome,
        rarity: item.raridade,
        rarityName: this.getRarityName(item.raridade),
        category: item.categoria,
        img: item.imagemUrl || CUBE_IMG_FALLBACK,
        locked: !meu,
        xp: meu?.xpAtual ?? 0,
        level: meu?.nivel ?? 1,
        description: item.descricao,
        dateAcquired: meu ? this.formatarData(meu.obtidoEm) : undefined,
      };
    });
  }

  // ---------- tipos de coleção ----------

  private tipoDe(categoria: string): string {
    return this.colecoes.find((c) => c.id === categoria)?.tipo ?? 'normal';
  }

  // Evento aberto = dentro de inicio e fim (e não desligado à mão)
  private eventoAberto(info: CubeCollectionInfo | undefined, agora: number): boolean {
    return (
      !!info &&
      info.ativo !== false &&
      typeof info.inicio === 'number' &&
      typeof info.fim === 'number' &&
      info.inicio <= agora &&
      agora <= info.fim
    );
  }

  // Só coleções normais e de evento (dentro das datas) entram na roleta
  private categoriaNaRoleta(categoria: string, agora: number): boolean {
    const tipo = this.tipoDe(categoria);
    if (tipo === 'normal') return true;
    if (tipo === 'evento') return this.eventoAberto(this.colecoes.find((c) => c.id === categoria), agora);
    return false; // oculto
  }

  // Cubos que podem sair no sorteio agora
  private get cubosSorteaveis(): Cube[] {
    const agora = Date.now();
    const sorteaveis = new Set(this.raridades.filter((r) => r.sorteavel).map((r) => r.id));
    return this.cubes.filter(
      (c) => sorteaveis.has(c.rarity) && this.categoriaNaRoleta(c.category, agora),
    );
  }

  // ---------- listas derivadas ----------

  // Recalcula tudo que a tela deriva dos cubos (chamar após carregar, abrir caixa, resgatar
  // e a cada minuto)
  private recalcular() {
    const agora = Date.now();
    const categoriasComCubo = new Set(this.cubes.filter((c) => !c.locked).map((c) => c.category));

    // Visibilidade:
    //  normal -> sempre | evento -> dentro das datas ou se o jogador já tem um cubo dela
    //  oculto -> só depois de ter um cubo dela, e mostrando apenas os cubos que ele tem
    const categoriaVisivel = (categoria: string): boolean => {
      const tipo = this.tipoDe(categoria);
      if (tipo === 'normal') return true;
      if (tipo === 'evento') {
        return (
          this.eventoAberto(this.colecoes.find((c) => c.id === categoria), agora) ||
          categoriasComCubo.has(categoria)
        );
      }
      return categoriasComCubo.has(categoria);
    };

    this.visiveis = this.cubes.filter(
      (c) =>
        categoriaVisivel(c.category) && (this.tipoDe(c.category) !== 'oculto' || !c.locked),
    );

    // Total máximo: normal + evento (mesmo com o evento fechado). Coleções ocultas não
    // entram no máximo, mas o que o jogador tem delas entra em "obtidos" (ex.: 45/40).
    const contados = this.cubes.filter((c) => this.tipoDe(c.category) !== 'oculto');
    this.totalContados = contados.length;
    this.totalObtidos = this.cubes.filter((c) => !c.locked).length;
    this.completo = contados.length > 0 && contados.every((c) => !c.locked);

    const porCategoria = new Map<string, Cube[]>();
    for (const cube of this.visiveis) {
      const lista = porCategoria.get(cube.category) ?? [];
      lista.push(cube);
      porCategoria.set(cube.category, lista);
    }

    this.grupos = [...porCategoria.entries()]
      .map(([id, cubos]) => {
        const info = this.colecoes.find((c) => c.id === id);
        const tipo = this.tipoDe(id);
        const ordenados = this.ordenarCubos(cubos);
        return {
          id,
          nome: this.getCollectionName(id),
          ordem: info?.ordem ?? 999,
          tipo,
          cubos: ordenados,
          obtidos: ordenados.filter((c) => !c.locked).length,
          total: tipo === 'oculto' ? 0 : ordenados.length,
        };
      })
      .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'));

    // Abas de raridade: só as que têm pelo menos um cubo visível
    this.abas = [
      { id: 'todos', nome: 'Todos' },
      ...this.raridades
        .filter((r) => this.visiveis.some((c) => c.rarity === r.id))
        .map((r) => ({ id: r.id, nome: r.nome })),
    ];
    if (!this.abas.some((a) => a.id === this.selectedCategory)) {
      this.selectedCategory = 'todos';
    }

    // "Cubo Grátis!": item aberto agora (dentro de inicio e fim, não desligado)
    // e que o jogador ainda não pegou nesta janela
    const disponiveis: CuboGratisView[] = [];
    for (const item of this.gratis) {
      const cubo = this.cubes.find((c) => c.id === item.cuboId);
      if (!cubo || item.ativo === false || item.inicio === null || item.fim === null) continue;
      if (agora < item.inicio || agora > item.fim) continue;

      const ultimo = this.ultimoResgate.get(item.cuboId);
      if (ultimo !== undefined && ultimo >= item.inicio) continue;

      disponiveis.push({ id: item.id, cubo, restante: this.formatarRestante(item.fim - agora) });
    }
    this.itensGratis = disponiveis;
  }

  // Raridade crescente (comum -> lendário) e, dentro da raridade, ordem alfabética
  private ordenarCubos(lista: Cube[]): Cube[] {
    return [...lista].sort(
      (a, b) =>
        this.getRarityOrder(a.rarity) - this.getRarityOrder(b.rarity) ||
        a.name.localeCompare(b.name, 'pt-BR'),
    );
  }

  private formatarRestante(ms: number): string {
    const min = Math.max(1, Math.ceil(ms / 60000));
    const dias = Math.floor(min / 1440);
    const horas = Math.floor((min % 1440) / 60);
    const minutos = min % 60;
    if (dias > 0) return `${dias}d ${horas}h`;
    if (horas > 0) return `${horas}h ${minutos}min`;
    return `${minutos}min`;
  }

  private formatarNome(id: string): string {
    return id.charAt(0).toUpperCase() + id.slice(1);
  }

  getCollectionName(id: string): string {
    return this.colecoes.find((c) => c.id === id)?.nome ?? this.formatarNome(id);
  }

  private formatarData(iso: string): string {
    return new Date(iso).toLocaleDateString('pt-BR');
  }

  trackById(_index: number, item: { id: string }): string {
    return item.id;
  }

  onImgError(event: Event) {
    usarImagemPadrao(event);
  }

  navigateToCubeView(cube: Cube) {
    if (!cube.locked) {
      this.router.navigate(['/cube-view'], { state: { cube } });
    }
  }

  // Lista plana usada nas abas de raridade (ordem alfabética)
  get filteredCubes(): Cube[] {
    return this.visiveis
      .filter((cube) => cube.rarity === this.selectedCategory)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  getRarityOrder(rarity: CubeRarity): number {
    const i = this.raridades.findIndex((r) => r.id === rarity);
    return i === -1 ? 999 : i;
  }

  getRarityName(rarity: CubeRarity): string {
    return this.raridades.find((r) => r.id === rarity)?.nome ?? rarity;
  }

  // ---------- roleta ----------

  // Sorteio ponderado por peso_common / peso_premium de cada raridade no Firebase
  private sortearRaridade(isPremium: boolean, pool: Cube[]): CubeRarity | null {
    const candidatas = this.raridades
      .map((r) => ({ id: r.id, peso: (isPremium ? r.peso_premium : r.peso_common) ?? 0 }))
      .filter((r) => r.peso > 0 && pool.some((c) => c.rarity === r.id));

    const total = candidatas.reduce((soma, r) => soma + r.peso, 0);
    if (total === 0) return null;

    let roll = Math.random() * total;
    for (const r of candidatas) {
      if (roll < r.peso) return r.id;
      roll -= r.peso;
    }
    return candidatas[candidatas.length - 1].id;
  }

  private sortearCubo(isPremium: boolean): Cube | null {
    const pool = this.cubosSorteaveis;
    const rarity = this.sortearRaridade(isPremium, pool);
    if (!rarity) return null;
    const daRaridade = pool.filter((c) => c.rarity === rarity);
    return daRaridade[Math.floor(Math.random() * daRaridade.length)];
  }

  // Atualiza o cubo local com o estado salvo e enfileira a animação de desbloqueio
  private aplicarCuboObtido(r: CubeOpenResult, categoriasObtidas: Set<string>) {
    const cube = this.cubes.find((c) => c.id === r.cuboId);
    if (!cube) return;

    cube.locked = false;
    cube.xp = r.estado.xpAtual;
    cube.level = r.estado.nivel;
    cube.dateAcquired = this.formatarData(r.estado.obtidoEm);

    // coleção nova = cubo novo de uma categoria da qual o jogador não tinha nenhum cubo
    const novaColecao = !r.repetido && !categoriasObtidas.has(cube.category);
    categoriasObtidas.add(cube.category);

    // cópia pra animação: se o mesmo cubo sair 2x, cada card mostra o seu estado
    this.showUnlockAnimationForCube({ ...cube }, r.repetido, r.subiuNivel, novaColecao);
  }

  private categoriasJaObtidas(): Set<string> {
    return new Set(this.cubes.filter((c) => !c.locked).map((c) => c.category));
  }

  // Sorteia, grava tudo numa transação e só então atualiza a tela
  async abrirCaixa(caixa: CubeStoreItem) {
    if (this.abrindo || this.resgatando || !this.uid) return;
    if (!this.config.roletaAtiva) {
      this.erro = 'A loja está temporariamente fechada.';
      return;
    }
    if (this.arestasSaldo < caixa.preco) {
      this.erro = 'Arestas insuficientes.';
      return;
    }

    this.abrindo = true;
    this.erro = '';

    try {
      const sorteados: string[] = [];
      for (let i = 0; i < caixa.quantidade; i++) {
        const cube = this.sortearCubo(caixa.premium);
        if (cube) sorteados.push(cube.id);
      }
      if (sorteados.length !== caixa.quantidade) {
        this.erro = 'Nenhum cubo disponível para sorteio.';
        return;
      }

      const resposta = await this.firebaseService.salvarAberturaCaixa(this.uid, caixa.id, sorteados);
      this.arestasSaldo = resposta.saldo;

      // coleções que o jogador já tinha antes desta compra (pra detectar coleção nova)
      const categoriasObtidas = this.categoriasJaObtidas();
      for (const r of resposta.resultados) {
        this.aplicarCuboObtido(r, categoriasObtidas);
      }
      this.recalcular();
    } catch (e: any) {
      switch (e?.code) {
        case 'roleta-desativada':
          this.config.roletaAtiva = false;
          this.erro = 'A loja está temporariamente fechada.';
          break;
        case 'saldo-insuficiente':
          this.erro = 'Arestas insuficientes.';
          this.arestasSaldo = await this.firebaseService.buscarArestas(this.uid);
          break;
        case 'caixa-invalida':
          this.erro = 'Essa caixa não está mais disponível.';
          break;
        default:
          this.erro = 'Não foi possível abrir a caixa. Tente novamente.';
      }
    } finally {
      this.abrindo = false;
    }
  }

  // ---------- cubo grátis ----------

  async resgatarGratis(item: CuboGratisView) {
    if (this.resgatando || this.abrindo || !this.uid) return;
    if (!this.config.roletaAtiva) {
      this.erro = 'A loja está temporariamente fechada.';
      return;
    }

    this.resgatando = true;
    this.erro = '';

    try {
      const categoriasObtidas = this.categoriasJaObtidas();
      const resultado = await this.firebaseService.resgatarCuboGratis(this.uid, item.id);
      this.ultimoResgate.set(resultado.cuboId, resultado.estado.ultimoResgateEm ?? Date.now());
      this.aplicarCuboObtido(resultado, categoriasObtidas);
      this.recalcular();
    } catch (e: any) {
      switch (e?.code) {
        case 'roleta-desativada':
          this.config.roletaAtiva = false;
          this.erro = 'A loja está temporariamente fechada.';
          break;
        case 'ja-resgatado':
        case 'item-indisponivel':
          this.erro = 'Este cubo não está mais disponível.';
          await this.carregar();
          break;
        case 'permission-denied':
          this.erro = 'Não foi possível resgatar agora. Confira a data e a hora do aparelho.';
          break;
        default:
          this.erro = 'Não foi possível resgatar o cubo. Tente novamente.';
      }
    } finally {
      this.resgatando = false;
    }
  }

  // ---------- animação de desbloqueio ----------

  showUnlockAnimationForCube(
    cube: Cube,
    repeated: boolean = false,
    leveledUp: boolean = false,
    newCollection: boolean = false,
  ) {
    this.displayQueue.push({ cube, repeated, leveledUp, newCollection });

    if (!this.showUnlockCard) {
      this.showNextCubeFromQueue();
    }
  }

  showNextCubeFromQueue() {
    if (this.displayQueue.length > 0) {
      const next = this.displayQueue.shift();
      if (next) {
        this.unlockedCube = next.cube;
        this.unlockedCubeIsRepeated = next.repeated;
        this.unlockedCubeLeveledUp = next.leveledUp;
        this.unlockedCubeNewCollection = next.newCollection;
        this.unlockedCubeCollectionName = this.getCollectionName(next.cube.category);
        this.showUnlockCard = true;
      }
    }
  }

  closeUnlockAnimation() {
    this.showUnlockCard = false;
    this.unlockedCube = null;
    this.unlockedCubeIsRepeated = false;
    this.unlockedCubeLeveledUp = false;
    this.unlockedCubeNewCollection = false;
    this.unlockedCubeCollectionName = '';

    setTimeout(() => {
      this.showNextCubeFromQueue();
    }, 150);
  }
}