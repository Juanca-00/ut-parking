import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class TicketService {
  private apiUrl = `${environment.apiUrl}/tickets`;

  private http = inject(HttpClient);

  // Envía el token JWT y deshabilita el caché del navegador para actualización instantánea
  private obtenerHeaders(): { headers: HttpHeaders } {
    const token = localStorage.getItem('ut_parking_token') || '';
    return {
      headers: new HttpHeaders({
        'Authorization': `Bearer ${token}`,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0'
      })
    };
  }

  // 1. Catálogo de Tarifas y Porcentaje de Ocupación (Sin caché)
  obtenerCatalogoYEstado(): Observable<any> {
    return this.http.get(`${this.apiUrl}/catalogo?t=${Date.now()}`, this.obtenerHeaders());
  }

  actualizarCatalogo(datos: any): Observable<any> {
    return this.http.put(`${this.apiUrl}/catalogo`, datos, this.obtenerHeaders());
  }

  // 2. Formulario de Entrada y Catálogo de Vehículos Activos
  registrarEntrada(datosEntrada: any): Observable<any> {
    return this.http.post(`${this.apiUrl}/entrada`, datosEntrada, this.obtenerHeaders());
  }

  obtenerActivos(): Observable<any[]> {
    return this.http.get<any[]>(`${this.apiUrl}/activos?t=${Date.now()}`, this.obtenerHeaders());
  }

  // 3. Formulario de Salida / Cobro
  registrarSalida(idTicket: string, datosSalida: any): Observable<any> {
    return this.http.put(`${this.apiUrl}/salida/${idTicket}`, datosSalida, this.obtenerHeaders());
  }

  // 4. Turno de caja (corte por turno, una sola caja)
  private get turnosUrl(): string {
    return this.apiUrl.replace(/\/tickets$/, '/turnos');
  }

  obtenerTurnoActual(): Observable<any> {
    return this.http.get(`${this.turnosUrl}/actual?t=${Date.now()}`, this.obtenerHeaders());
  }

  abrirTurno(): Observable<any> {
    return this.http.post(`${this.turnosUrl}/abrir`, {}, this.obtenerHeaders());
  }

  cerrarTurno(datos: { efectivoContado?: number | null; notas?: string }): Observable<any> {
    return this.http.post(`${this.turnosUrl}/cerrar`, datos, this.obtenerHeaders());
  }

  // Solo administrador: cerrar el turno de un operador que se fue sin hacer su corte
  cerrarTurnoPorId(id: string, datos: { efectivoContado?: number | null; notas?: string }): Observable<any> {
    return this.http.post(`${this.turnosUrl}/${id}/cerrar`, datos, this.obtenerHeaders());
  }

  listarTurnos(limite = 30): Observable<any[]> {
    return this.http.get<any[]>(`${this.turnosUrl}?limite=${limite}&t=${Date.now()}`, this.obtenerHeaders());
  }

  obtenerCobrosDeTurno(id: string): Observable<any> {
    return this.http.get(`${this.turnosUrl}/${id}/cobros?t=${Date.now()}`, this.obtenerHeaders());
  }

  // Foto del comprobante bajo demanda (las listas ya no la incluyen)
  obtenerComprobante(idTicket: string): Observable<any> {
    return this.http.get(`${this.apiUrl}/${idTicket}/comprobante`, this.obtenerHeaders());
  }

  // API DE TERCEROS 1: QuickChart QR API (CDN de baja latencia, carga en <100ms)
  generarUrlQrBoleto(folio: string, placa: string, tipo: string): string {
    const textoQr = encodeURIComponent(`UT-PARKING|FOLIO:${folio}|PLACA:${placa}|TIPO:${tipo}`);
    return `https://quickchart.io/qr?text=${textoQr}&size=180&margin=1`;
  }

  // API DE TERCEROS 2: Consulta meteorológica en tiempo real (Aguascalientes Centro)
  obtenerClimaAguascalientes(): Observable<any> {
    return this.http.get(
      'https://api.open-meteo.com/v1/forecast?latitude=21.8818&longitude=-102.2916&current_weather=true'
    );
  }
}