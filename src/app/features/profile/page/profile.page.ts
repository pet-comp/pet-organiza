import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule, NavController, AlertController, ToastController } from '@ionic/angular';
import { Router } from '@angular/router';

import { OrganizaButtonComponent } from 'src/app/shared/components/organiza-button/organiza-button.component';
import { OrganizaInputComponent } from 'src/app/shared/components/organiza-input/organiza-input.component';
import { UserProfile, AppSettings } from 'src/app/core/models/user.model';

import { AuthService } from 'src/app/core/services/auth.service';
import { FirebaseService } from 'src/app/services/firebase.service';

@Component({
  selector: 'app-profile',
  templateUrl: './profile.page.html',
  styleUrls: ['./profile.page.scss'],
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    OrganizaButtonComponent,
    OrganizaInputComponent,
  ],
})
export class ProfilePage implements OnInit {
  user: UserProfile = {
    id: '',
    name: '',
    username: '',
    email: '',
    birthDate: '',
    totalCubos: 0,
    arestas: 0,
    cuboEquipado: 'pet_cubo',
  };

  private dadosOriginais: UserProfile | null = null;

  isEditing = false;
  isSaving = false;
  erros: { [key: string]: string } = {};
  tocado: { [key: string]: boolean } = {};

  settings: AppSettings = {
    darkMode: false,
    notifications: true,
    habitReminders: true,
    soundEffects: true,
    language: 'Português (BR)',
  };

  constructor(
    private router: Router,
    private navCtrl: NavController,
    private alertCtrl: AlertController,
    private toastCtrl: ToastController,
    private authService: AuthService,
    private firebaseService: FirebaseService,
  ) {}

  ngOnInit(): void {
    void this.carregarPerfil();
  }

  get avatarImageUrl(): string {
    return this.authService.avatarImageUrl();
  }

  async carregarPerfil(): Promise<void> {
    try {
      const uid = await this.authService.waitForUid();

      if (!uid) {
        this.router.navigate(['/auth/login']);
        return;
      }

      // Garante que os dados estejam carregados antes de preencher a tela.
      await this.authService.carregarUsuario(uid);

      const usuarioAtual = this.authService.currentUser();

      if (!usuarioAtual) {
        this.router.navigate(['/auth/login']);
        return;
      }

      this.user = { ...usuarioAtual };
      this.dadosOriginais = { ...usuarioAtual };
    } catch (error) {
      console.error('Erro ao carregar perfil:', error);
      await this.mostrarToast(
        'Não foi possível carregar suas informações.',
        'danger',
      );
    }
  }

  goBack(): void {
    this.navCtrl.back();
  }

  startEditing(): void {
    this.dadosOriginais = { ...this.user };
    this.isEditing = true;
  }
  
  cancelEditing(): void {
    if (this.dadosOriginais) {
      this.user = { ...this.dadosOriginais };
    }

    this.erros = {};
    this.tocado = {};
    this.isEditing = false;
  }

  validarNome(nome: string): string | null {
    const nomeLimpo = nome.trim();

    if (nomeLimpo.length < 8)
      return 'Nome completo inválido.';

    if (!/^[\p{L}\s'-]+$/u.test(nomeLimpo))
      return 'Nome completo deve conter apenas letras, espaços, hífens ou apóstrofos.';

    if (/[\u200B-\u200D\uFEFF\u3164\u1160]/.test(nomeLimpo))
      return 'Nome completo deve conter apenas letras, espaços, hífens ou apóstrofos.';

    if (!/\p{L}/u.test(nomeLimpo))
      return 'Nome completo deve conter pelo menos uma letra.';

    return null;
  }

  normalizarNome(nome: string): string {
    return nome
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/([-'])\1+/g, '$1')
      .replace(/\s*-\s*/g, '-')
      .replace(/\s*'\s*/g, "'");
  }

  validarUsername(username: string): string | null {
    const userLimpo = username.trim();
    const userLower = userLimpo.toLocaleLowerCase();

    const reservados = [
      'admin',
      'root',
      'support',
      'system',
      'administrator',
      'moderator',
      'staff'
    ];

    if (!userLimpo)
      return 'Nome de usuário obrigatório.';

    if (userLimpo.length < 3)
      return 'Nome de usuário deve ter pelo menos 3 caracteres.';

    if (userLimpo.length > 20)
      return 'Nome de usuário deve ter no máximo 20 caracteres.';

    if (!/^[a-zA-Z0-9_]+$/.test(userLimpo))
      return 'Nome de usuário só pode ter letras, números e underline.';

    if (/[\u200B-\u200D\uFEFF\u3164\u1160]/.test(userLimpo))
      return 'Nome de usuário só pode ter letras, números e underline.';

    if (!/[a-zA-Z]/.test(userLimpo))
      return 'Nome de usuário deve conter pelo menos uma letra.';

    if (reservados.includes(userLower))
      return 'Nome de usuário em uso.';

    return null;
  }

  validarNascimento(): string | null {
    const numeros = (this.user.birthDate ?? '').replace(/\D/g, '');

    if (numeros.length < 8)
      return 'Data de nascimento incompleta.';

    const dia = parseInt(numeros.slice(0, 2), 10);
    const mes = parseInt(numeros.slice(2, 4), 10);
    const ano = parseInt(numeros.slice(4, 8), 10);

    const data = new Date(ano, mes - 1, dia);
    const anoAtual = new Date().getFullYear();

    if (
      data.getFullYear() !== ano ||
      data.getMonth() !== mes - 1 ||
      data.getDate() !== dia
    ) {
      return 'Data de nascimento inválida.';
    }

    if (ano < anoAtual - 120 || ano >= anoAtual)
      return 'Data de nascimento fora do intervalo permitido.';

    return null;
  }

  // Validação em tempo real do nome.
  onNomeChange(valor: string): void {
    this.user.name = valor;

    if (this.tocado['nome'])
      this.erros['nome'] = this.validarNome(valor) ?? '';
  }

  onNomeBlur(): void {
    this.tocado['nome'] = true;
    this.erros['nome'] = this.validarNome(this.user.name) ?? '';
  }

  // Validação em tempo real do username.
  onUsernameChange(valor: string): void {
    this.user.username = valor;

    if (this.tocado['username'])
      this.erros['username'] = this.validarUsername(valor) ?? '';
  }

  async onUsernameBlur(): Promise<void> {
    this.tocado['username'] = true;

    const erroFormato = this.validarUsername(this.user.username);

    if (erroFormato) {
      this.erros['username'] = erroFormato;
      return;
    }

    const uid = this.authService.getUid();

    if (!uid) {
      this.erros['username'] = 'Não foi possível identificar sua conta.';
      return;
    }

    try {
      const disponivel = await this.firebaseService.usernameDisponivel(
        this.user.username.trim(),
        uid
      );

      this.erros['username'] = disponivel
        ? ''
        : 'Nome de usuário em uso.';
    } catch (error) {
      console.error('Erro ao verificar username:', error);
      this.erros['username'] = 'Não foi possível verificar a disponibilidade.';
    }
  }

  // Validação em tempo real do nascimento.
  onNascimentoChange(valor: string): void {
    this.user.birthDate = valor;

    if (this.tocado['nascimento'])
      this.erros['nascimento'] = this.validarNascimento() ?? '';
  }

  onNascimentoBlur(): void {
    this.tocado['nascimento'] = true;
    this.erros['nascimento'] = this.validarNascimento() ?? '';
  }

  async saveChanges(): Promise<void> {
    if (this.isSaving) return;

    // Normaliza os dados antes da validação, como no cadastro.
    const nome = this.normalizarNome(this.user.name ?? '');
    const username = (this.user.username ?? '').trim();
    const nascimento = (this.user.birthDate ?? '').trim();

    this.user.name = nome;
    this.user.username = username;

    // Marca os campos como tocados para exibir os erros.
    this.tocado = {
      nome: true,
      username: true,
      nascimento: true
    };

    this.erros = {};

    const erroNome = this.validarNome(nome);
    if (erroNome)
      this.erros['nome'] = erroNome;

    const erroUsername = this.validarUsername(username);
    if (erroUsername)
      this.erros['username'] = erroUsername;

    const erroNascimento = this.validarNascimento();
    if (erroNascimento)
      this.erros['nascimento'] = erroNascimento;

    if (Object.keys(this.erros).length > 0) {
      await this.mostrarToast(
        Object.values(this.erros)[0],
        'warning'
      );
      return;
    }

    const uid = this.authService.getUid();

    if (!uid) {
      await this.mostrarToast(
        'Não foi possível identificar sua conta.',
        'danger'
      );
      return;
    }

    this.isSaving = true;

    try {
      // Verifica novamente a disponibilidade do username.
      const disponivel = await this.firebaseService.usernameDisponivel(
        username,
        uid
      );

      if (!disponivel) {
        this.erros['username'] = 'Nome de usuário em uso.';
        await this.mostrarToast(
          this.erros['username'],
          'warning'
        );
        return;
      }

      // Confirmação antes de salvar.
      const alert = await this.alertCtrl.create({
        header: 'Confirmar alterações',
        message: 'Tem certeza de que deseja salvar essas alterações no seu perfil?',
        buttons: [
          {
            text: 'Voltar',
            role: 'cancel'
          },
          {
            text: 'Sim, salvar',
            role: 'confirm'
          }
        ]
      });

      await alert.present();

      const { role } = await alert.onDidDismiss();

      if (role !== 'confirm') return;

      await this.firebaseService.atualizarPerfil(uid, {
        nome,
        username: username.toLowerCase(),
        nascimento
      });

      await this.authService.carregarUsuario(uid);

      const usuarioAtual = this.authService.currentUser();

      if (usuarioAtual) {
        this.user = { ...usuarioAtual };
        this.dadosOriginais = { ...usuarioAtual };
      }

      this.erros = {};
      this.tocado = {};
      this.isEditing = false;

      await this.mostrarToast(
        'Informações atualizadas com sucesso!',
        'success'
      );

    } catch (error: any) {
      console.error('Erro ao atualizar perfil:', error);

      if (error?.code === 'username-already-in-use') {
        this.erros['username'] = 'Nome de usuário em uso.';

        await this.mostrarToast(
          'Esse nome de usuário já está em uso.',
          'danger'
        );
      } else {
        await this.mostrarToast(
          'Não foi possível atualizar suas informações.',
          'danger'
        );
      }
    } finally {
      this.isSaving = false;
    }
  }


  private async mostrarToast(
    mensagem: string,
    cor: 'success' | 'danger' | 'warning',
  ): Promise<void> {
    const toast = await this.toastCtrl.create({
      message: mensagem,
      duration: 2500,
      position: 'bottom',
      color: cor,
    });

    await toast.present();
  }

  async confirmLogout(): Promise<void> {
    const alert = await this.alertCtrl.create({
      header: 'Encerrar Sessão',
      message: 'Tem certeza que deseja sair da sua conta?',
      buttons: [
        {
          text: 'Cancelar',
          role: 'cancel',
        },
        {
          text: 'Sair',
          role: 'destructive',
          handler: () => {
            this.handleLogout();
          },
        },
      ],
    });

    await alert.present();
  }

  handleLogout(): void {
    this.authService.logout();
    this.router.navigate(['/auth/login']);
  }

  async openAvatarSelector(): Promise<void> {
    const toast = await this.toastCtrl.create({
      message: 'Acesse a Coleção de Cubos para escolher seu avatar!',
      duration: 2500,
      position: 'bottom',
    });

    await toast.present();
  }
}