// Serviço de autenticação (login, logout)
import { Injectable, signal, inject } from '@angular/core';
import { Auth, authState } from '@angular/fire/auth';
import { UserProfile } from '../models/user.model';
import { FirebaseService } from 'src/app/services/firebase.service';
import { isToday, getLocalTodayString } from '../utils/date.utils';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private auth = inject(Auth);
  private firebaseService = inject(FirebaseService);

  // Estado global do usuário
  currentUser = signal<UserProfile | null>(null);

  // Imagem do avatar resolvida pelo catálogo, sem persistir no perfil.
  avatarImageUrl = signal<string>('assets/cubes/pet_cube.svg');

  constructor() {
    authState(this.auth).subscribe(async (user) => {
      if (user) {
        await this.carregarUsuario(user.uid);
      } else {
        this.currentUser.set(null);
        this.avatarImageUrl.set('assets/cubes/pet_cube.svg');
      }
    });
  }

  getUid(): string | null {
    return this.currentUser()?.id || this.auth.currentUser?.uid || null;
  }

  async waitForUid(): Promise<string | null> {
    const existingUid = this.getUid();
    if (existingUid) return existingUid;

    return new Promise<string | null>((resolve) => {
      const unsub = this.auth.onAuthStateChanged((user) => {
        unsub();
        resolve(user?.uid ?? null);
      });
    });
  }

  async carregarUsuario(uid: string): Promise<void> {
    const dados = await this.firebaseService.buscarPerfil(uid);

    if (!dados) {
      this.currentUser.set(null);
      return;
    }

    const jaRecebeuHoje =
      isToday(dados.lastDailyRewardDate) && dados.dailyReward === true;

    if (dados.dailyReward === true && !jaRecebeuHoje) {
      await this.firebaseService.atualizarUsuario(uid, {
        dailyReward: false,
      });
    }

    // Cada documento da subcoleção representa um cubo.
    const cubos = await this.firebaseService.buscarCubosDoUsuario(uid);
    const cuboEquipado = dados.cuboEquipado ?? 'pet_cubo';

    // A imagem é buscada no catálogo pelo ID do cubo equipado.
    const imagemCubo =
      await this.firebaseService.buscarImagemCubo(cuboEquipado);

    this.avatarImageUrl.set(
      imagemCubo || 'assets/cubes/pet_cube.svg',
    );

    this.currentUser.set({
      id: uid,
      name: dados.nome || dados.name || '',
      username: dados.username || '',
      email: dados.email || '',
      birthDate: dados.nascimento || '',
      totalCubos: cubos.length,
      arestas: dados.arestas ?? 0,
      cuboEquipado,
      dailyReward: jaRecebeuHoje,
      lastDailyRewardDate: dados.lastDailyRewardDate,
    });
  }

  // Resgata a recompensa diária de arestas
  async resgatarRecompensaDiaria(arestas: number = 12): Promise<void> {
    const user = this.currentUser();
    if (!user) return;

    const novasArestas = (user.arestas ?? 0) + arestas;
    const hoje = getLocalTodayString();

    await this.firebaseService.resgatarRecompensaDiaria(
      user.id,
      arestas,
    );

    this.atualizarDadosLocais({
      dailyReward: true,
      lastDailyRewardDate: hoje,
      arestas: novasArestas,
    });
  }

  // Atualiza os dados do estado global localmente
  atualizarDadosLocais(novosDados: Partial<UserProfile>) {
    this.currentUser.update((user) =>
      user ? { ...user, ...novosDados } : null,
    );
  }

  // Limpa os dados, usar no logout
  logout() {
    this.currentUser.set(null);
    this.avatarImageUrl.set('assets/cubes/pet_cube.svg');
  }
}