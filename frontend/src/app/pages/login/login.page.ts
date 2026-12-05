import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController, ToastController } from '@ionic/angular/lazy';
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
  lento = false; // el servidor tarda: probablemente está "despertando" (plan gratuito de Render)
  private temporizadorLento: ReturnType<typeof setTimeout> | null = null;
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
  private cdr = inject(ChangeDetectorRef);

  ionViewWillEnter() {
    // Solo si aún no existe ningún administrador se ofrece la configuración inicial
    this.authService.estadoSistema().subscribe({
      next: (res) => {
        this.requiereConfiguracionInicial = res.requiereConfiguracionInicial;
        this.refrescar();
      },
      error: () => {
        this.requiereConfiguracionInicial = false;
        this.refrescar();
      }
    });
  }

  // Angular 22 no redibuja solo al llegar respuestas del servidor en esta app: se fuerza aquí
  private refrescar() {
    this.cdr.detectChanges();
  }

  private empezarEspera() {
    this.cargando = true;
    this.lento = false;
    if (this.temporizadorLento) clearTimeout(this.temporizadorLento);
    this.temporizadorLento = setTimeout(() => {
      this.lento = true;
      this.refrescar();
    }, 3000);
  }

  private terminarEspera() {
    this.cargando = false;
    this.lento = false;
    if (this.temporizadorLento) clearTimeout(this.temporizadorLento);
  }

  iniciarSesion() {
    if (this.cargando) return;
    this.empezarEspera();
    this.authService.login(this.credenciales).subscribe({
      next: async (res) => {
        this.terminarEspera();
        this.nombreUsuario = res.usuario.nombre;
        this.debeCambiarPassword = !!res.debeCambiarPassword;
        this.passwordTemporal = this.credenciales.password;
        if (res.requiereConsentimiento) {
          this.modalConsentimiento = true;
          this.refrescar();
          return;
        }
        await this.continuar();
      },
      error: async (err) => {
        this.terminarEspera();
        this.refrescar();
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
    if (this.cargando) return;
    this.empezarEspera();
    this.authService.aceptarConsentimiento().subscribe({
      next: async () => {
        this.terminarEspera();
        this.modalConsentimiento = false;
        this.refrescar();
        await this.continuar();
      },
      error: async (err) => {
        this.terminarEspera();
        this.modalConsentimiento = false;
        this.authService.cerrarSesion();
        this.refrescar();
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
    if (this.cargando) return; // no cerrar la sesión mientras se registra la aceptación
    this.modalConsentimiento = false;
    this.authService.cerrarSesion();
    this.mostrarToast('Sin aceptar el aviso de privacidad no es posible usar el sistema.', 'medium');
  }

  // Después del aviso de privacidad: si la contraseña es temporal, se exige cambiarla
  private async continuar() {
    if (this.debeCambiarPassword) {
      this.modalPasswordObligatoria = true;
      this.refrescar();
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
    this.refrescar();
    await this.mostrarToast(`Hola, ${this.nombreUsuario}.`, 'success');
    this.router.navigate(['/home']);
  }

  private async mostrarToast(message: string, color: string) {
    const toast = await this.toastCtrl.create({ message, duration: 2500, color, position: 'top' });
    await toast.present();
  }
}
