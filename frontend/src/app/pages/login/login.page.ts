import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController, ToastController } from '@ionic/angular';
import { AuthService } from '../../services/auth';

@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
  standalone: false
})
export class LoginPage {
  credenciales = {
    correo: '',
    password: ''
  };

  cargando = false;
  requiereConfiguracionInicial = false;
  modalConsentimiento = false;
  modalPasswordObligatoria = false;
  passwordTemporal = '';
  private debeCambiarPassword = false;
  private nombreUsuario = '';

  private authService = inject(AuthService);
  private router = inject(Router);
  private alertCtrl = inject(AlertController);
  private toastCtrl = inject(ToastController);

  ionViewWillEnter() {
    // Solo si aún no existe ningún administrador se ofrece la configuración inicial
    this.authService.estadoSistema().subscribe({
      next: (res) => (this.requiereConfiguracionInicial = res.requiereConfiguracionInicial),
      error: () => (this.requiereConfiguracionInicial = false)
    });
  }

  iniciarSesion() {
    this.cargando = true;
    this.authService.login(this.credenciales).subscribe({
      next: async (res) => {
        this.cargando = false;
        this.nombreUsuario = res.usuario.nombre;
        this.debeCambiarPassword = !!res.debeCambiarPassword;
        this.passwordTemporal = this.credenciales.password;
        if (res.requiereConsentimiento) {
          this.modalConsentimiento = true;
          return;
        }
        await this.continuar();
      },
      error: async (err) => {
        this.cargando = false;
        const alert = await this.alertCtrl.create({
          header: err.error?.codigo === 'CAJA_OCUPADA' ? 'Caja ocupada' : 'No se pudo iniciar sesión',
          message: err.error?.mensaje || 'Correo o contraseña incorrectos.',
          buttons: ['Entendido']
        });
        await alert.present();
      }
    });
  }

  aceptarConsentimiento() {
    this.cargando = true;
    this.authService.aceptarConsentimiento().subscribe({
      next: async () => {
        this.cargando = false;
        this.modalConsentimiento = false;
        await this.continuar();
      },
      error: async (err) => {
        this.cargando = false;
        this.modalConsentimiento = false;
        this.authService.cerrarSesion();
        const alert = await this.alertCtrl.create({
          header: err.error?.codigo === 'CAJA_OCUPADA' ? 'Caja ocupada' : 'No se pudo continuar',
          message: err.error?.mensaje || 'No se pudo registrar tu aceptación. Intenta de nuevo.',
          buttons: ['Entendido']
        });
        await alert.present();
      }
    });
  }

  rechazarConsentimiento() {
    this.modalConsentimiento = false;
    this.authService.cerrarSesion();
    this.mostrarToast('Sin aceptar el aviso de privacidad no es posible usar el sistema.', 'medium');
  }

  // Después del aviso de privacidad: si la contraseña es temporal, se exige cambiarla
  private async continuar() {
    if (this.debeCambiarPassword) {
      this.modalPasswordObligatoria = true;
      return;
    }
    await this.entrar();
  }

  async passwordObligatoriaCambiada() {
    this.modalPasswordObligatoria = false;
    this.debeCambiarPassword = false;
    this.passwordTemporal = '';
    await this.mostrarToast('Contraseña guardada. Usa la nueva a partir de ahora.', 'success');
    await this.entrar();
  }

  salirSinCambiarPassword() {
    this.modalPasswordObligatoria = false;
    this.passwordTemporal = '';
    this.authService.cerrarSesion();
    this.mostrarToast('Debes crear tu propia contraseña para usar el sistema.', 'medium');
  }

  private async entrar() {
    this.credenciales = { correo: '', password: '' };
    await this.mostrarToast(`Hola, ${this.nombreUsuario}.`, 'success');
    this.router.navigate(['/home']);
  }

  private async mostrarToast(message: string, color: string) {
    const toast = await this.toastCtrl.create({ message, duration: 2500, color, position: 'top' });
    await toast.present();
  }
}
