import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController, ToastController } from '@ionic/angular/lazy';
import { AuthService } from '../../services/auth'; // Ajusta a '../../services/auth' si tu archivo no tiene .service

@Component({
  selector: 'app-registro',
  templateUrl: './registro.page.html',
  styleUrls: ['./registro.page.scss'],
  standalone: false
})
export class RegistroPage {
  usuario = {
    nombre: '',
    correo: '',
    password: '',
    rol: 'administrador',
    consentimientoAceptado: false
  };

  modalAvisoAbierto = false;
  cargando = false;

  private authService = inject(AuthService);
  private router = inject(Router);
  private alertCtrl = inject(AlertController);
  private toastCtrl = inject(ToastController);
  private cdr = inject(ChangeDetectorRef);

  // Si ya existe un administrador, esta pantalla no aplica: las altas las hace él desde "Personal"
  ionViewWillEnter() {
    this.authService.estadoSistema().subscribe({
      next: async (res) => {
        if (!res.requiereConfiguracionInicial) {
          await this.mostrarAlerta('Configuración ya realizada', 'El sistema ya tiene administrador. Pídele que te dé de alta.');
          this.router.navigate(['/login']);
        }
      }
    });
  }

  abrirAvisoPrivacidad(estado: boolean) {
    this.modalAvisoAbierto = estado;
  }

  aceptarDesdeModal() {
    this.usuario.consentimientoAceptado = true;
    this.modalAvisoAbierto = false;
  }

  async registrarUsuario() {
    if (!this.usuario.consentimientoAceptado) {
      this.mostrarAlerta('Consentimiento requerido', 'Debes leer y aceptar el Aviso de Privacidad para crear tu cuenta.');
      return;
    }

    this.cargando = true;
    this.authService.registrar(this.usuario).subscribe({
      next: async () => {
        this.cargando = false;
        this.cdr.detectChanges();
        const toast = await this.toastCtrl.create({
          message: 'Cuenta de administrador creada. Ya puedes iniciar sesión.',
          duration: 3000,
          color: 'success',
          position: 'top'
        });
        await toast.present();
        this.router.navigate(['/login']);
      },
      error: (err) => {
        this.cargando = false;
        this.cdr.detectChanges();
        const msg = err.error?.mensaje || err.error?.errores?.[0]?.msg || 'Verifica que los datos sean válidos (contraseña mínimo 8 caracteres).';
        this.mostrarAlerta('Error en el registro', msg);
      }
    });
  }

  async mostrarAlerta(header: string, message: string) {
    const alert = await this.alertCtrl.create({
      header,
      message,
      buttons: ['Entendido']
    });
    await alert.present();
  }
}