import { inject } from '@angular/core';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Router } from '@angular/router';
import { catchError, throwError, timeout, TimeoutError } from 'rxjs';

/**
 * Interceptor global de errores HTTP.
 * - 401 (token vencido o inválido): cierra la sesión y regresa al login.
 *   El JWT dura 8 h (un turno), así que esto evita pantallas "congeladas" al terminar el turno.
 * - 0 (sin conexión / backend apagado): reemplaza el mensaje por uno entendible para el operador.
 * - Límite de 5 s por petición: en el celular, si el backend está apagado, el firewall de
 *   Windows descarta la conexión en silencio y Safari esperaría más de un minuto.
 */
const LIMITE_MS = 5000;
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);

  return next(req).pipe(
    timeout(LIMITE_MS),
    catchError((err: unknown) => {
      if (err instanceof TimeoutError) {
        return throwError(() => new HttpErrorResponse({
          status: 0,
          url: req.url,
          error: {
            mensaje: 'El servidor no respondió a tiempo. Verifica tu conexión a internet o que el backend esté encendido.'
          }
        }));
      }
      if (err instanceof HttpErrorResponse) {
        const esLogin = req.url.includes('/auth/login');

        // La caja pasó a otro responsable (p. ej. el administrador cerró este turno y entró otro operador)
        if (err.status === 409 && err.error?.codigo === 'CAJA_OCUPADA' && !esLogin) {
          localStorage.removeItem('ut_parking_token');
          localStorage.removeItem('ut_parking_usuario');
          localStorage.removeItem('ut_parking_seccion');
          router.navigate(['/login']);
        }

        if (err.status === 401 && !esLogin) {
          localStorage.removeItem('ut_parking_token');
          localStorage.removeItem('ut_parking_usuario');
          localStorage.removeItem('ut_parking_seccion');
          router.navigate(['/login']);
        }

        if (err.status === 0) {
          return throwError(() => new HttpErrorResponse({
            status: 0,
            url: err.url ?? undefined,
            error: {
              mensaje: 'No se pudo conectar con el servidor. Verifica tu conexión a internet o que el backend esté encendido.'
            }
          }));
        }
      }
      return throwError(() => err);
    })
  );
};
