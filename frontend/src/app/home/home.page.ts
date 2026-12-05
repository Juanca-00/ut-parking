import { Component, OnInit, ChangeDetectorRef, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { AlertController, ToastController } from '@ionic/angular/lazy';
import { AuthService } from '../services/auth'; // Ajusta a '../services/auth' si tu archivo no incluye .service
import { TicketService } from '../services/ticket.service';

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: false,
})
export class HomePage implements OnInit {
  usuario: any = null;
  seccionActual: string = 'operacion';
  private static readonly SECCIONES = ['operacion', 'catalogo', 'personal', 'corte', 'apis'];
  private static readonly CLAVE_SECCION = 'ut_parking_seccion';

  ocupacion = {
    autosActivos: 0,
    capacidadTotal: 40,
    porcentaje: 0,
    requiereLlaves: false,
    camionetasActivas: 0,
    cupoMaximoCamionetas: 8,
    cupoCamionetasLleno: false
  };

  catalogo: any = {
    capacidadTotal: 40,
    cupoMaximoCamionetas: 8,
    tarifaUnicaHora: 22,
    costoBoletoPerdido: 150,
    categorias: []
  };

  nuevaEntrada = {
    placa: '',
    tipoVehiculo: 'Automóvil',
    dejoLlaves: false,
    notasUbicacion: ''
  };

  boletoReciente: any = null;
  urlQrReciente: string = '';

  vehiculosActivos: any[] = [];
  filtroPlaca: string = '';

  ticketSeleccionado: any = null;
  datosCobro = {
    metodoPago: 'Efectivo',
    boletoPerdido: false,
    comprobanteUrl: ''
  };
  subiendoArchivoNube: boolean = false;

  comprobanteEnVista: string | null = null;

  // Corte de caja por turno (una sola caja, un responsable a la vez)
  corteCaja: any = {
    turno: null,
    resumen: null,
    cobros: [],
    esMio: false
  };
  turnos: any[] = []; // historial (administrador)

  // Detalle de un turno (administrador)
  turnoDetalle: any = null;
  cobrosDetalle: any[] = [];
  cargandoDetalle = false;
  comprobanteDetalle: string | null = null;

  modalPassword = false;

  // Personal (administrador)
  usuarios: any[] = [];
  nuevoUsuario = { nombre: '', correo: '', password: '', rol: 'operador' };
  creandoUsuario = false;

  mapaUrlSegura: SafeResourceUrl;
  climaActual: any = null;

  private authService = inject(AuthService);
  private ticketService = inject(TicketService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private alertCtrl = inject(AlertController);
  private toastCtrl = inject(ToastController);
  private sanitizer = inject(DomSanitizer);
  private cdr = inject(ChangeDetectorRef);

  constructor() {
    const urlMapa = 'https://maps.google.com/maps?q=Venustiano+Carranza+309,+Zona+Centro,+Aguascalientes&t=&z=17&ie=UTF8&iwloc=&output=embed';
    this.mapaUrlSegura = this.sanitizer.bypassSecurityTrustResourceUrl(urlMapa);
  }

  ngOnInit() {
    this.inicializarPanel();
  }

  ionViewWillEnter() {
    this.inicializarPanel();
  }

  inicializarPanel() {
    this.usuario = this.authService.obtenerUsuarioActual();
    if (!this.usuario) {
      this.router.navigate(['/login']);
      return;
    }
    this.restaurarSeccion();
    this.cargarDatosEstacionamiento();
    this.cargarClimaApi();
  }

  // ------------------------------------------------------------ Pestaña actual (sobrevive a recargas)
  // Se guarda en la URL (?seccion=corte) y en localStorage como respaldo (p. ej. app en pantalla de inicio).
  private seccionPermitida(seccion: string | null): seccion is string {
    if (!seccion || !HomePage.SECCIONES.includes(seccion)) return false;
    const soloAdmin = seccion === 'catalogo' || seccion === 'personal';
    return !soloAdmin || this.usuario?.rol === 'administrador';
  }

  private restaurarSeccion() {
    const deUrl = this.route.snapshot.queryParamMap.get('seccion');
    let guardada: string | null = null;
    try {
      guardada = localStorage.getItem(HomePage.CLAVE_SECCION);
    } catch {
      guardada = null;
    }
    const seccion = [deUrl, guardada].find((s) => this.seccionPermitida(s));
    this.seccionActual = seccion || 'operacion';
    this.recordarSeccion();
  }

  cambiarSeccion(seccion: string) {
    if (!this.seccionPermitida(seccion)) return;
    this.seccionActual = seccion;
    this.recordarSeccion();
    this.cdr.detectChanges();
  }

  private recordarSeccion() {
    try {
      localStorage.setItem(HomePage.CLAVE_SECCION, this.seccionActual);
    } catch {
      // almacenamiento no disponible: basta con la URL
    }
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { seccion: this.seccionActual },
      replaceUrl: true
    });
  }

  cargarDatosEstacionamiento() {
    this.ticketService.obtenerCatalogoYEstado().subscribe({
      next: (res) => {
        this.catalogo = res.catalogo;
        this.ocupacion = res.ocupacion;
        if (this.ocupacion.requiereLlaves) {
          this.nuevaEntrada.dejoLlaves = true;
        }
        if (this.ocupacion.cupoCamionetasLleno && this.nuevaEntrada.tipoVehiculo === 'Camioneta') {
          this.nuevaEntrada.tipoVehiculo = 'Automóvil';
        }
        this.cdr.detectChanges();
      }
    });

    this.ticketService.obtenerActivos().subscribe({
      next: (activos) => {
        this.vehiculosActivos = [...activos];
        this.cdr.detectChanges();
      }
    });

    this.cargarTurno();
    if (this.usuario?.rol === 'administrador') {
      this.cargarTurnos();
      this.cargarUsuarios();
    }
  }

  // ------------------------------------------------------------ Detalle de turno (administrador)
  abrirDetalleTurno(t: any) {
    this.turnoDetalle = t;
    this.cobrosDetalle = [];
    this.comprobanteDetalle = null;
    this.cargandoDetalle = true;
    this.ticketService.obtenerCobrosDeTurno(t._id).subscribe({
      next: (res) => {
        // Un turno abierto trae su resumen en vivo desde la lista; uno cerrado, el guardado al cierre
        this.turnoDetalle = { ...res.turno, resumen: t.estado === 'abierto' ? t.resumen : res.turno.resumen };
        this.cobrosDetalle = res.cobros;
        this.cargandoDetalle = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.cargandoDetalle = false;
        this.cdr.detectChanges();
        this.mostrarToast(err.error?.mensaje || 'No se pudo cargar el detalle del turno.', 'danger');
      }
    });
  }

  cerrarDetalleTurno() {
    this.turnoDetalle = null;
    this.cobrosDetalle = [];
    this.comprobanteDetalle = null;
    this.cdr.detectChanges();
  }

  verComprobanteDetalle(ticket: any) {
    this.ticketService.obtenerComprobante(ticket._id).subscribe({
      next: (res) => {
        this.comprobanteDetalle = res.comprobanteUrl;
        this.cdr.detectChanges();
      },
      error: (err) => this.mostrarToast(err.error?.mensaje || 'No se pudo cargar el comprobante.', 'danger')
    });
  }

  // Duración legible entre dos fechas ("3 h 20 min", "1 d 4 h"); si no hay fin, hasta ahora
  duracion(desde: any, hasta?: any): string {
    const minutos = Math.max(0, Math.floor(((hasta ? new Date(hasta) : new Date()).getTime() - new Date(desde).getTime()) / 60000));
    const d = Math.floor(minutos / 1440);
    const h = Math.floor((minutos % 1440) / 60);
    const m = minutos % 60;
    if (d > 0) return `${d} d ${h} h`;
    if (h > 0) return `${h} h ${m} min`;
    return `${m} min`;
  }

  // Desglose por método y por persona que cobró (para el detalle del turno)
  get cobrosPorPersona(): { nombre: string; cobros: number; total: number }[] {
    const mapa = new Map<string, { nombre: string; cobros: number; total: number }>();
    for (const c of this.cobrosDetalle) {
      const nombre = c.nombreCobradoPor || 'Sin registro';
      const fila = mapa.get(nombre) || { nombre, cobros: 0, total: 0 };
      fila.cobros += 1;
      fila.total += c.totalCobrado || 0;
      mapa.set(nombre, fila);
    }
    return [...mapa.values()].sort((a, b) => b.total - a.total);
  }

  // ------------------------------------------------------------ Personal (administrador)
  cargarUsuarios() {
    this.authService.listarUsuarios().subscribe({
      next: (usuarios) => {
        this.usuarios = usuarios;
        this.cdr.detectChanges();
      }
    });
  }

  get nuevoUsuarioValido(): boolean {
    const u = this.nuevoUsuario;
    return u.nombre.trim().length >= 3 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(u.correo.trim()) && u.password.length >= 8 && /[A-Za-z]/.test(u.password) && /\d/.test(u.password);
  }

  crearUsuario() {
    if (!this.nuevoUsuarioValido || this.creandoUsuario) return;
    this.creandoUsuario = true;
    this.authService.crearUsuario({ ...this.nuevoUsuario, correo: this.nuevoUsuario.correo.trim() }).subscribe({
      next: (res) => {
        this.creandoUsuario = false;
        this.cdr.detectChanges();
        this.nuevoUsuario = { nombre: '', correo: '', password: '', rol: 'operador' };
        this.mostrarToast(`${res.mensaje} Comparte su correo y contraseña en persona.`, 'success');
        this.cargarUsuarios();
      },
      error: (err) => {
        this.creandoUsuario = false;
        this.cdr.detectChanges();
        this.mostrarToast(err.error?.mensaje || 'No se pudo dar de alta al usuario.', 'danger');
      }
    });
  }

  passwordCambiada() {
    this.modalPassword = false;
    this.mostrarToast('Contraseña actualizada. Tus otras sesiones se cerraron.', 'success');
  }

  async restablecerPassword(u: any) {
    const alert = await this.alertCtrl.create({
      header: `Restablecer contraseña de ${u.nombre}`,
      message: 'Asigna una contraseña temporal y entrégala en persona. Al entrar, deberá cambiarla por una propia. Sus sesiones abiertas se cerrarán.',
      inputs: [{ name: 'passwordNueva', type: 'text', placeholder: 'Temporal: 8+ caracteres, letras y números' }],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Asignar',
          handler: (datos) => {
            const pass = String(datos.passwordNueva || '');
            if (pass.length < 8 || !/[A-Za-z]/.test(pass) || !/\d/.test(pass)) {
              this.mostrarToast('La contraseña debe tener al menos 8 caracteres, con letras y números.', 'danger');
              return false;
            }
            this.authService.restablecerPassword(u._id, pass).subscribe({
              next: (res) => {
                this.mostrarToast(res.mensaje, 'success');
                this.cargarUsuarios();
              },
              error: (err) => this.mostrarToast(err.error?.mensaje || 'No se pudo restablecer la contraseña.', 'danger')
            });
            return true;
          }
        }
      ]
    });
    await alert.present();
  }

  async cambiarEstadoUsuario(u: any) {
    const activar = u.activo === false;
    const alert = await this.alertCtrl.create({
      header: activar ? `Reactivar a ${u.nombre}` : `Desactivar a ${u.nombre}`,
      message: activar
        ? 'Podrá volver a iniciar sesión con su correo y contraseña.'
        : 'Ya no podrá iniciar sesión. Su historial de entradas, cobros y turnos se conserva.',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: activar ? 'Reactivar' : 'Desactivar',
          role: activar ? undefined : 'destructive',
          handler: () => {
            this.authService.cambiarEstadoUsuario(u._id, activar).subscribe({
              next: (res) => {
                this.mostrarToast(res.mensaje, activar ? 'success' : 'medium');
                this.cargarUsuarios();
              },
              error: (err) => this.mostrarToast(err.error?.mensaje || 'No se pudo actualizar el usuario.', 'danger')
            });
          }
        }
      ]
    });
    await alert.present();
  }

  // ------------------------------------------------------------ Turno de caja
  cargarTurno() {
    this.ticketService.obtenerTurnoActual().subscribe({
      next: (res) => {
        this.corteCaja = res;
        this.cdr.detectChanges();
      }
    });
  }

  cargarTurnos() {
    this.ticketService.listarTurnos().subscribe({
      next: (turnos) => {
        this.turnos = turnos;
        this.cdr.detectChanges();
      }
    });
  }

  get puedoCerrarTurno(): boolean {
    return !!this.corteCaja.turno && (this.corteCaja.esMio || this.usuario?.rol === 'administrador');
  }

  iniciarTurno() {
    this.ticketService.abrirTurno().subscribe({
      next: () => {
        this.mostrarToast('Turno iniciado. La caja queda a tu cargo.', 'success');
        this.cargarDatosEstacionamiento();
      },
      error: (err) => this.mostrarToast(err.error?.mensaje || 'No se pudo iniciar el turno.', 'danger')
    });
  }

  private formatoPesos(n: number | null | undefined): string {
    return (n || 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
  }

  private leerEfectivo(valor: any): number | null | 'invalido' {
    if (valor === undefined || valor === null || String(valor).trim() === '') return null;
    const n = Number(valor);
    return Number.isFinite(n) && n >= 0 ? n : 'invalido';
  }

  /** Corte del turno abierto: lo hace el responsable de la caja (o el administrador). */
  async hacerCorte() {
    const turno = this.corteCaja.turno;
    if (!turno) return;
    const esperado = this.corteCaja.resumen?.totalEfectivo || 0;
    const ajeno = !this.corteCaja.esMio;

    const alert = await this.alertCtrl.create({
      header: ajeno ? `Cerrar turno de ${turno.nombreOperador}` : 'Hacer corte de caja',
      message: `Efectivo esperado en caja: ${this.formatoPesos(esperado)}. Cuenta el efectivo y captúralo para registrar sobrantes o faltantes.`,
      inputs: [
        { name: 'efectivoContado', type: 'number', min: 0, placeholder: 'Efectivo contado (MXN)' },
        { name: 'notas', type: 'textarea', placeholder: ajeno ? 'Motivo del cierre (ej. se retiró sin hacer corte)' : 'Notas (opcional)' }
      ],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Cerrar turno',
          handler: (datos) => {
            const efectivo = this.leerEfectivo(datos.efectivoContado);
            if (efectivo === 'invalido') {
              this.mostrarToast('El efectivo contado debe ser un número mayor o igual a 0.', 'danger');
              return false;
            }
            const peticion = ajeno
              ? this.ticketService.cerrarTurnoPorId(turno._id, { efectivoContado: efectivo, notas: datos.notas })
              : this.ticketService.cerrarTurno({ efectivoContado: efectivo, notas: datos.notas });
            peticion.subscribe({
              next: (res) => this.mostrarResumenCierre(res.turno, !ajeno),
              error: (err) => this.mostrarToast(err.error?.mensaje || 'No se pudo cerrar el turno.', 'danger')
            });
            return true;
          }
        }
      ]
    });
    await alert.present();
  }

  private async mostrarResumenCierre(turno: any, eraMio: boolean) {
    const r = turno.resumen || {};
    let diferencia = '';
    if (turno.diferencia !== null && turno.diferencia !== undefined) {
      diferencia = turno.diferencia === 0
        ? ' La caja cuadra exactamente.'
        : turno.diferencia > 0
          ? ` Sobrante: ${this.formatoPesos(turno.diferencia)}.`
          : ` Faltante: ${this.formatoPesos(Math.abs(turno.diferencia))}.`;
    }
    const cerrarSesionAlTerminar = eraMio && this.usuario?.rol === 'operador';

    const alert = await this.alertCtrl.create({
      header: 'Turno cerrado',
      message: `${r.cobros || 0} cobros. Efectivo: ${this.formatoPesos(r.totalEfectivo)}. ` +
        `Transferencias: ${this.formatoPesos(r.totalTransferencia)}. Total: ${this.formatoPesos(r.totalIngresos)}.${diferencia}`,
      backdropDismiss: false,
      buttons: [
        { text: 'Enviar por WhatsApp', handler: () => { this.enviarCorteWhatsApp(turno); return false; } },
        { text: cerrarSesionAlTerminar ? 'Cerrar sesión' : 'Listo', role: 'confirm' }
      ]
    });
    await alert.present();
    await alert.onDidDismiss();

    if (cerrarSesionAlTerminar) {
      this.authService.cerrarSesion();
      this.router.navigate(['/login']);
    } else {
      this.cargarDatosEstacionamiento();
    }
  }

  verComprobante(ticket: any) {
    this.ticketService.obtenerComprobante(ticket._id).subscribe({
      next: (res) => {
        this.comprobanteEnVista = res.comprobanteUrl;
        this.cdr.detectChanges();
      },
      error: (err) => this.mostrarToast(err.error?.mensaje || 'No se pudo cargar el comprobante.', 'danger')
    });
  }

  cargarClimaApi() {
    this.ticketService.obtenerClimaAguascalientes().subscribe({
      next: (res) => {
        this.climaActual = res.current_weather;
        this.cdr.detectChanges();
      }
    });
  }

  async verificarSeleccionTipo() {
    if (this.nuevaEntrada.tipoVehiculo === 'Camioneta' && this.ocupacion.cupoCamionetasLleno) {
      const alert = await this.alertCtrl.create({
        header: 'Cupo de Camionetas Agotado',
        message: `No hay cupo para más camionetas. Actualmente se encuentran ${this.ocupacion.camionetasActivas} de ${this.ocupacion.cupoMaximoCamionetas} camionetas permitidas dentro del estacionamiento.`,
        buttons: ['Entendido']
      });
      await alert.present();
      this.nuevaEntrada.tipoVehiculo = 'Automóvil';
      this.cdr.detectChanges();
    }
  }

  async registrarEntradaVehiculo() {
    if (this.nuevaEntrada.tipoVehiculo === 'Camioneta' && this.ocupacion.cupoCamionetasLleno) {
      const alert = await this.alertCtrl.create({
        header: 'Ingreso Bloqueado',
        message: 'Se ha alcanzado el límite máximo de 8 camionetas activas. No es posible ingresar otra camioneta hasta que se registre una salida.',
        buttons: ['Aceptar']
      });
      await alert.present();
      return;
    }

    if (this.ocupacion.requiereLlaves) {
      this.nuevaEntrada.dejoLlaves = true;
    }

    this.ticketService.registrarEntrada(this.nuevaEntrada).subscribe({
      next: (res) => {
        // 1. Generar boleto y QR instantáneo
        this.boletoReciente = res.ticket;
        this.urlQrReciente = this.ticketService.generarUrlQrBoleto(
          res.ticket.folio,
          res.ticket.placa,
          res.ticket.tipoVehiculo
        );

        // 2. Insertar inmediatamente en la lista en pantalla sin esperar recarga
        this.vehiculosActivos = [res.ticket, ...this.vehiculosActivos];

        // 3. Limpiar formulario
        this.nuevaEntrada = {
          placa: '',
          tipoVehiculo: 'Automóvil',
          dejoLlaves: this.ocupacion.requiereLlaves,
          notasUbicacion: ''
        };

        this.cdr.detectChanges();
        // 4. Sincronizar contadores de ocupación con el backend
        this.cargarDatosEstacionamiento();
        this.mostrarToast('Entrada registrada. Imprima y entregue el boleto físico en caseta.', 'success');
      },
      error: async (err) => {
        const alert = await this.alertCtrl.create({
          header: 'No se pudo registrar la entrada',
          message: err.error?.mensaje || 'Error al registrar entrada del vehículo.',
          buttons: ['Aceptar']
        });
        await alert.present();
      }
    });
  }

  get vehiculosFiltrados() {
    if (!this.filtroPlaca.trim()) return this.vehiculosActivos;
    return this.vehiculosActivos.filter(v =>
      v.placa.toLowerCase().includes(this.filtroPlaca.toLowerCase()) ||
      v.folio.toLowerCase().includes(this.filtroPlaca.toLowerCase())
    );
  }

  prepararSalida(ticket: any) {
    this.ticketSeleccionado = ticket;
    this.datosCobro = {
      metodoPago: 'Efectivo',
      boletoPerdido: false,
      comprobanteUrl: ''
    };
    this.cdr.detectChanges();
  }

  // Tarifa congelada al momento de la entrada (si el ticket no la tiene, usa la vigente)
  tarifaDeTicket(ticket: any): number {
    return ticket?.tarifaPorHora || this.catalogo.tarifaUnicaHora || 22;
  }

  horasACobrar(ticket: any): number {
    if (!ticket) return 0;
    const diferenciaMs = new Date().getTime() - new Date(ticket.horaEntrada).getTime();
    const minutos = Math.max(1, Math.ceil(diferenciaMs / (1000 * 60)));
    return Math.ceil(minutos / 60);
  }

  // Tiempo transcurrido legible: "45 min", "3 h 20 min", "1 d 4 h"
  tiempoDentro(ticket: any): string {
    if (!ticket) return '';
    const minutos = Math.max(0, Math.floor((new Date().getTime() - new Date(ticket.horaEntrada).getTime()) / 60000));
    const dias = Math.floor(minutos / 1440);
    const horas = Math.floor((minutos % 1440) / 60);
    const mins = minutos % 60;
    if (dias > 0) return `${dias} d ${horas} h`;
    if (horas > 0) return `${horas} h ${mins} min`;
    return `${mins} min`;
  }

  calcularTotalEstimado(ticket: any): number {
    if (!ticket) return 0;
    let total = this.horasACobrar(ticket) * this.tarifaDeTicket(ticket);
    if (this.datosCobro.boletoPerdido) {
      total += this.catalogo.costoBoletoPerdido || 150;
    }
    return total;
  }

  // Compresión instantánea de fotografía con HTML5 Canvas (reduce de ~5MB a ~45KB para carga inmediata)
  subirComprobanteNube(event: any) {
    const archivo = event.target.files[0];
    if (!archivo) return;

    this.subiendoArchivoNube = true;
    this.cdr.detectChanges();

    const lector = new FileReader();
    lector.onload = (e: any) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxWidth = 800;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          // Comprime a formato JPEG ligero (calidad 0.7)
          this.datosCobro.comprobanteUrl = canvas.toDataURL('image/jpeg', 0.7);
        } else {
          this.datosCobro.comprobanteUrl = e.target.result;
        }

        this.subiendoArchivoNube = false;
        this.cdr.detectChanges();
        this.mostrarToast('Fotografía del comprobante optimizada y anclada al ticket.', 'primary');
      };
      img.src = e.target.result;
    };
    lector.readAsDataURL(archivo);
  }

  async confirmarCobroSalida() {
    if (!this.ticketSeleccionado) return;

    if (this.datosCobro.metodoPago === 'Transferencia' && !this.datosCobro.comprobanteUrl) {
      const alert = await this.alertCtrl.create({
        header: 'Comprobante Obligatorio',
        message: 'Para pagos por transferencia es indispensable tomar o adjuntar la fotografía del comprobante bancario antes de finalizar el cobro.',
        buttons: ['Entendido']
      });
      await alert.present();
      return;
    }

    const idCobrado = this.ticketSeleccionado._id;

    this.ticketService.registrarSalida(idCobrado, this.datosCobro).subscribe({
      next: (res) => {
        // 1. Retirar inmediatamente el vehículo de la lista de activos en pantalla
        this.vehiculosActivos = this.vehiculosActivos.filter(v => v._id !== idCobrado);
        this.ticketSeleccionado = null;
        this.cdr.detectChanges();

        // 2. Sincronizar corte de caja y contadores con el servidor
        this.cargarDatosEstacionamiento();
        this.mostrarToast(`Cobro finalizado: $${res.ticket.totalCobrado}.00 MXN (${res.ticket.metodoPago})`, 'success');
      },
      error: (err) => {
        this.mostrarToast(err.error?.mensaje || 'Error al procesar el cobro', 'danger');
      }
    });
  }

  guardarCatalogo() {
    this.ticketService.actualizarCatalogo(this.catalogo).subscribe({
      next: () => {
        this.cargarDatosEstacionamiento();
        this.mostrarToast('Configuración del catálogo actualizada en MongoDB Atlas.', 'success');
      },
      error: (err) => this.mostrarToast(err.error?.mensaje || 'Error al actualizar el catálogo.', 'danger')
    });
  }

  enviarCorteWhatsApp(turnoCerrado?: any) {
    const turno = turnoCerrado || this.corteCaja.turno;
    const r = turnoCerrado ? turnoCerrado.resumen : this.corteCaja.resumen;
    if (!turno || !r) {
      this.mostrarToast('No hay un turno para reportar.', 'warning');
      return;
    }
    const fecha = (d: any) => d
      ? new Date(d).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
      : 'en curso';

    let mensaje = `CORTE DE CAJA - UT PARKING\n` +
      `Responsable: ${turno.nombreOperador}\n` +
      `Inicio de turno: ${fecha(turno.apertura)}\n` +
      `Fin de turno: ${fecha(turno.cierre)}\n` +
      `Cobros: ${r.cobros}\n` +
      `Efectivo: ${this.formatoPesos(r.totalEfectivo)}\n` +
      `Transferencias: ${this.formatoPesos(r.totalTransferencia)}\n` +
      `Boletos perdidos: ${r.boletosPerdidos}\n` +
      `TOTAL DEL TURNO: ${this.formatoPesos(r.totalIngresos)}`;
    if (turno.efectivoContado !== null && turno.efectivoContado !== undefined) {
      mensaje += `\nEfectivo contado: ${this.formatoPesos(turno.efectivoContado)}` +
        `\nDiferencia: ${this.formatoPesos(turno.diferencia)}`;
    }
    if (turno.nombreCerradoPor && turno.nombreCerradoPor !== turno.nombreOperador) {
      mensaje += `\nTurno cerrado por: ${turno.nombreCerradoPor}`;
    }
    if (turno.notasCierre) {
      mensaje += `\nNotas: ${turno.notasCierre}`;
    }

    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(mensaje)}`;
    window.open(url, '_blank');
  }

  imprimirBoletoFisico() {
    if (!this.boletoReciente) return;

    const ventanaImpresion = window.open('', '_blank', 'width=400,height=600');
    if (!ventanaImpresion) {
      window.print();
      return;
    }

    const fechaEntrada = new Date(this.boletoReciente.horaEntrada).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });
    const htmlBoleto = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Boleto ${this.boletoReciente.folio}</title>
        <style>
          body {
            font-family: Arial, sans-serif;
            text-align: center;
            margin: 0;
            padding: 16px;
            color: #000;
          }
          .ticket-box {
            border: 1px solid #000;
            padding: 16px;
            max-width: 300px;
            margin: 0 auto;
          }
          h2, h3, p { margin: 6px 0; }
          .qr-img { width: 150px; height: 150px; margin: 10px auto; display: block; }
          .aviso { font-size: 11px; margin-top: 12px; border-top: 1px dashed #000; padding-top: 8px; text-align: justify; }
        </style>
      </head>
      <body>
        <div class="ticket-box">
          <h3>UT PARKING - ZONA CENTRO</h3>
          <p style="font-size: 12px;">BOLETO FÍSICO DE CONTROL</p>
          <h2>FOLIO: ${this.boletoReciente.folio}</h2>
          <img class="qr-img" src="${this.urlQrReciente}" alt="QR" />
          <p><strong>Placa:</strong> ${this.boletoReciente.placa}</p>
          <p><strong>Categoría:</strong> ${this.boletoReciente.tipoVehiculo}</p>
          <p><strong>Tarifa general:</strong> $${this.boletoReciente.tarifaPorHora}.00 MXN / hora o fracción</p>
          <p><strong>Llaves en caseta:</strong> ${this.boletoReciente.dejoLlaves ? 'SÍ (En resguardo)' : 'NO'}</p>
          <p><strong>Entrada:</strong> ${fechaEntrada}</p>
          <div class="aviso">
            <strong>CONDICIONES:</strong> Es obligatorio presentar este boleto físico en caseta para retirar su vehículo. El extravío del boleto genera un cargo adicional de $${this.catalogo.costoBoletoPerdido}.00 MXN. Pagos únicamente en efectivo o transferencia bancaria.
          </div>
        </div>
        <script>
          window.onload = function() {
            window.print();
            window.close();
          };
        </script>
      </body>
      </html>
    `;

    ventanaImpresion.document.open();
    ventanaImpresion.document.write(htmlBoleto);
    ventanaImpresion.document.close();
  }

  async mostrarToast(message: string, color: string) {
    const toast = await this.toastCtrl.create({
      message,
      duration: 3000,
      color,
      position: 'top'
    });
    await toast.present();
  }

  async salir() {
    const turno = this.corteCaja.turno;
    const tengoLaCaja = !!turno && this.corteCaja.esMio;

    if (tengoLaCaja && this.usuario?.rol === 'operador') {
      const alert = await this.alertCtrl.create({
        header: 'Primero haz tu corte de caja',
        message: 'No puedes cerrar sesión con la caja a tu cargo. Haz el corte para entregar el turno.',
        buttons: [
          { text: 'Volver', role: 'cancel' },
          { text: 'Hacer corte', handler: () => { this.cambiarSeccion('corte'); this.hacerCorte(); } }
        ]
      });
      await alert.present();
      return;
    }

    if (tengoLaCaja) {
      const alert = await this.alertCtrl.create({
        header: 'Tienes la caja abierta',
        message: 'Si sales sin hacer el corte, ningún operador podrá iniciar sesión hasta que cierres este turno.',
        buttons: [
          { text: 'Hacer corte', handler: () => { this.cambiarSeccion('corte'); this.hacerCorte(); } },
          { text: 'Salir de todos modos', role: 'destructive', handler: () => this.cerrarSesionYSalir() }
        ]
      });
      await alert.present();
      return;
    }

    this.cerrarSesionYSalir();
  }

  private cerrarSesionYSalir() {
    this.authService.cerrarSesion();
    this.router.navigate(['/login']);
  }
}
