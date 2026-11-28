import { Component, Input, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule, NavController, AlertController, ToastController } from '@ionic/angular';
import { Router } from '@angular/router';

import { OrganizaButtonComponent } from 'src/app/shared/components/organiza-button/organiza-button.component';
import { Cube, usarImagemPadrao } from 'src/app/core/models/cube.model';
import { AuthService } from 'src/app/core/services/auth.service';
import { FirebaseService } from 'src/app/services/firebase.service';

@Component({
  selector: 'app-cube-view',
  templateUrl: './cube-view.page.html',
  styleUrls: ['./cube-view.page.scss'],
  standalone: true,
  imports: [CommonModule, IonicModule, OrganizaButtonComponent],
})
export class CubeViewPage implements OnInit {
  @Input() cube?: Cube;

  private authService = inject(AuthService);
  private firebaseService = inject(FirebaseService);
  private alertController = inject(AlertController);
  private toastController = inject(ToastController);

  isSavingAvatar = false;

  constructor(
    private navCtrl: NavController,
    private router: Router,
  ) {
    const navigation = this.router.getCurrentNavigation();
    this.cube = navigation?.extras.state?.['cube'] || undefined;
  }

  ngOnInit() {
    if (!this.cube && history.state?.cube) {
      this.cube = history.state.cube;
    }
  }

  get isSelectedAvatar(): boolean {
    return this.authService.currentUser()?.cuboEquipado === this.cube?.id;
  }

  async usarComoAvatar(): Promise<void> {
    if (!this.cube || this.isSelectedAvatar || this.isSavingAvatar) {
      return;
    }

    const uid = await this.authService.waitForUid();

    if (!uid) {
      await this.mostrarToast('Você precisa estar logado.', 'danger');
      return;
    }

    this.isSavingAvatar = true;

    try {
      await this.firebaseService.definirAvatar(uid, this.cube.id);
      await this.authService.carregarUsuario(uid);

    } catch (error: any) {
      console.error('Erro ao definir avatar:', error);

      if (error?.code === 'cubo-nao-obtido') {
        await this.mostrarToast(
          'Você ainda não possui esse cubo.',
          'danger',
        );
      } else {
        await this.mostrarToast(
          'Não foi possível atualizar seu avatar.',
          'danger',
        );
      }
    } finally {
      this.isSavingAvatar = false;
    }
  }

  private async mostrarToast(
    mensagem: string,
    cor: 'success' | 'danger',
  ): Promise<void> {
    const toast = await this.toastController.create({
      message: mensagem,
      duration: 2500,
      position: 'bottom',
      color: cor,
    });

    await toast.present();
  }

  onImgError(event: Event) {
    usarImagemPadrao(event);
  }

  goBack() {
    this.navCtrl.back();
  }
}