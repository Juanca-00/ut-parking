import { ChangeDetectorRef, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular/lazy';
import { AuthService } from '../../services/auth';

/**
 * Formulario para cambiar la contraseña propia.
 * - Modo voluntario: pide la contraseña actual (botón en el encabezado).
 * - Modo obligatorio: primer acceso con contraseña temporal; la actual llega por @Input y no se vuelve a pedir.
 */
@Component({
  selector: 'app-cambiar-password',
  standalone: true,
  imports: [FormsModule, IonicModule],
  templateUrl: './cambiar-password.component.html',
  styleUrls: ['./cambiar-password.component.scss']
})
export class CambiarPasswordComponent {
  @Input() obligatorio = false;
  @Input() passwordActualConocida = '';
  @Output() listo = new EventEmitter<void>();
  @Output() cancelar = new EventEmitter<void>();

  private authService = inject(AuthService);
  private cdr = inject(ChangeDetectorRef);

  datos = { actual: '', nueva: '', confirmar: '' };
  guardando = false;
  error = '';

  get tieneLongitud(): boolean { return this.datos.nueva.length >= 8; }
  get tieneLetra(): boolean { return /[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(this.datos.nueva); }
  get tieneNumero(): boolean { return /\d/.test(this.datos.nueva); }
  // Parte del correo antes de la @ (la contraseña no debe contenerla; el servidor también lo valida)
  get usuarioCorreo(): string {
    return (this.authService.obtenerUsuarioActual()?.correo || '').split('@')[0].toLowerCase();
  }
  get sinCorreo(): boolean {
    return !!this.datos.nueva && (!this.usuarioCorreo || !this.datos.nueva.toLowerCase().includes(this.usuarioCorreo));
  }
  get coinciden(): boolean { return !!this.datos.nueva && this.datos.nueva === this.datos.confirmar; }
  get actual(): string { return this.passwordActualConocida || this.datos.actual; }

  get valido(): boolean {
    return !!this.actual && this.tieneLongitud && this.tieneLetra && this.tieneNumero && this.sinCorreo && this.coinciden;
  }

  guardar() {
    if (!this.valido || this.guardando) return;
    if (!this.authService.obtenerToken()) {
      this.error = 'Tu sesión se cerró. Vuelve a iniciar sesión para cambiar la contraseña.';
      return;
    }
    this.guardando = true;
    this.error = '';
    this.authService.cambiarPassword({ passwordActual: this.actual, passwordNueva: this.datos.nueva }).subscribe({
      next: () => {
        this.guardando = false;
        this.datos = { actual: '', nueva: '', confirmar: '' };
        this.cdr.detectChanges();
        this.listo.emit();
      },
      error: (err) => {
        this.guardando = false;
        this.error = err.error?.mensaje || 'No se pudo cambiar la contraseña.';
        this.cdr.detectChanges();
      }
    });
  }
}
