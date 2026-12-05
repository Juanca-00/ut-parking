import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private apiUrl = `${environment.apiUrl}/auth`;

  private http = inject(HttpClient);

  private headersSesion(): { headers: HttpHeaders } {
    return { headers: new HttpHeaders({ Authorization: `Bearer ${this.obtenerToken() || ''}` }) };
  }

  // Configuración inicial: crear el PRIMER administrador (solo funciona si aún no existe ninguno)
  registrar(datosUsuario: any): Observable<any> {
    return this.http.post(`${this.apiUrl}/register`, datosUsuario);
  }

  // ¿Falta configurar el primer administrador?
  estadoSistema(): Observable<{ requiereConfiguracionInicial: boolean }> {
    return this.http.get<{ requiereConfiguracionInicial: boolean }>(`${this.apiUrl}/estado`);
  }

  // Primer inicio de sesión de un usuario dado de alta por el administrador
  aceptarConsentimiento(): Observable<any> {
    return this.http.post(`${this.apiUrl}/consentimiento`, {}, this.headersSesion());
  }

  // Cambiar mi contraseña: el backend devuelve un token nuevo (las demás sesiones se cierran)
  cambiarPassword(datos: { passwordActual: string; passwordNueva: string }): Observable<any> {
    return this.http.patch(`${this.apiUrl}/password`, datos, this.headersSesion()).pipe(
      tap((res: any) => {
        if (res.token) {
          localStorage.setItem('ut_parking_token', res.token);
        }
      })
    );
  }

  // ---- Personal (solo administrador)
  crearUsuario(datos: { nombre: string; correo: string; password: string; rol: string }): Observable<any> {
    return this.http.post(`${this.apiUrl}/register`, datos, this.headersSesion());
  }

  listarUsuarios(): Observable<any[]> {
    return this.http.get<any[]>(`${this.apiUrl}/usuarios?t=${Date.now()}`, this.headersSesion());
  }

  restablecerPassword(id: string, passwordNueva: string): Observable<any> {
    return this.http.patch(`${this.apiUrl}/usuarios/${id}/password`, { passwordNueva }, this.headersSesion());
  }

  cambiarEstadoUsuario(id: string, activo: boolean): Observable<any> {
    return this.http.patch(`${this.apiUrl}/usuarios/${id}/activo`, { activo }, this.headersSesion());
  }

  login(credenciales: { correo: string; password: string }): Observable<any> {
    return this.http.post(`${this.apiUrl}/login`, credenciales).pipe(
      tap((respuesta: any) => {
        if (respuesta.token) {
          localStorage.setItem('ut_parking_token', respuesta.token);
          localStorage.setItem('ut_parking_usuario', JSON.stringify(respuesta.usuario));
        }
      })
    );
  }

  obtenerToken(): string | null {
    return localStorage.getItem('ut_parking_token');
  }

  esAdministrador(): boolean {
    return this.obtenerUsuarioActual()?.rol === 'administrador';
  }

  obtenerUsuarioActual() {
    const usuario = localStorage.getItem('ut_parking_usuario');
    return usuario ? JSON.parse(usuario) : null;
  }

  esOperador(): boolean {
    return this.obtenerUsuarioActual()?.rol === 'operador';
  }

  cerrarSesion() {
    localStorage.removeItem('ut_parking_token');
    localStorage.removeItem('ut_parking_usuario');
    localStorage.removeItem('ut_parking_seccion'); // el siguiente usuario empieza en Caseta
  }
}