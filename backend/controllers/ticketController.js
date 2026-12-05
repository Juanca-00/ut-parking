const Ticket = require('../models/Ticket');
const CatalogoTarifa = require('../models/CatalogoTarifa');
const { turnoParaOperar, ErrorCaja } = require('./turnoController');
const { validarImagen, guardarComprobante, enlaceComprobante } = require('../services/almacenamiento');

// Responde errores de caja (409 caja ocupada) con su mensaje y código
const responderErrorCaja = (res, error) =>
  res.status(error.status).json({ mensaje: error.message, codigo: error.codigo });

// Obtener o inicializar el Catálogo de Tarifas y estado de ocupación
exports.obtenerCatalogoYEstado = async (req, res) => {
  try {
    let catalogo = await CatalogoTarifa.findOne();

    if (!catalogo) {
      catalogo = await CatalogoTarifa.create({
        capacidadTotal: 40,
        cupoMaximoCamionetas: 8,
        tarifaUnicaHora: 22,
        costoBoletoPerdido: 150,
        categorias: [
          { tipoVehiculo: 'Automóvil', tarifaHora: 22, descripcion: 'Sedán / Hatchback estándar' },
          { tipoVehiculo: 'Camioneta', tarifaHora: 22, descripcion: 'SUV / Pick-up / Van (Cupo limitado a 8 unidades)' },
          { tipoVehiculo: 'Motocicleta', tarifaHora: 22, descripcion: 'Motocicletas y scooters' }
        ]
      });
    } else if (!catalogo.tarifaUnicaHora || !catalogo.cupoMaximoCamionetas) {
      // Migración única de catálogos antiguos a los que les faltan estos campos.
      // OJO: solo rellena valores AUSENTES; nunca sobrescribe lo que el administrador guardó.
      catalogo.tarifaUnicaHora = catalogo.tarifaUnicaHora || 22;
      catalogo.cupoMaximoCamionetas = catalogo.cupoMaximoCamionetas || 8;
      catalogo.categorias = catalogo.categorias.map(c => ({
        tipoVehiculo: c.tipoVehiculo,
        tarifaHora: catalogo.tarifaUnicaHora,
        descripcion: c.descripcion
      }));
      await catalogo.save();
    }

    const autosActivos = await Ticket.countDocuments({ estado: 'activo' });
    const camionetasActivas = await Ticket.countDocuments({ estado: 'activo', tipoVehiculo: 'Camioneta' });
    const porcentajeOcupacion = Math.round((autosActivos / catalogo.capacidadTotal) * 100);
    const maxCamionetas = catalogo.cupoMaximoCamionetas || 8;

    res.json({
      catalogo,
      ocupacion: {
        autosActivos,
        capacidadTotal: catalogo.capacidadTotal,
        porcentaje: porcentajeOcupacion,
        requiereLlaves: porcentajeOcupacion >= 50,
        camionetasActivas,
        cupoMaximoCamionetas: maxCamionetas,
        cupoCamionetasLleno: camionetasActivas >= maxCamionetas
      }
    });
  } catch (error) {
    console.error('Error al obtener catálogo:', error);
    res.status(500).json({ mensaje: 'Error al obtener el catálogo de tarifas.' });
  }
};

// Actualizar el Catálogo de Tarifas
exports.actualizarCatalogo = async (req, res) => {
  try {
    const { capacidadTotal, cupoMaximoCamionetas, tarifaUnicaHora, costoBoletoPerdido, categorias } = req.body;

    // Validación de parámetros numéricos
    const esEnteroPositivo = (v) => Number.isInteger(Number(v)) && Number(v) > 0;
    if (!esEnteroPositivo(capacidadTotal) || !esEnteroPositivo(cupoMaximoCamionetas)) {
      return res.status(400).json({ mensaje: 'La capacidad total y el cupo de camionetas deben ser números enteros mayores a 0.' });
    }
    if (Number(cupoMaximoCamionetas) > Number(capacidadTotal)) {
      return res.status(400).json({ mensaje: 'El cupo de camionetas no puede ser mayor que la capacidad total.' });
    }
    if (!(Number(tarifaUnicaHora) > 0) || !(Number(costoBoletoPerdido) >= 0)) {
      return res.status(400).json({ mensaje: 'La tarifa debe ser mayor a 0 y la penalización no puede ser negativa.' });
    }

    let catalogo = await CatalogoTarifa.findOne();

    const tarifaPareja = Number(tarifaUnicaHora) || 22;
    const categoriasActualizadas = (categorias || []).map(c => ({
      ...c,
      tarifaHora: tarifaPareja
    }));

    if (!catalogo) {
      catalogo = new CatalogoTarifa({
        capacidadTotal,
        cupoMaximoCamionetas: cupoMaximoCamionetas || 8,
        tarifaUnicaHora: tarifaPareja,
        costoBoletoPerdido,
        categorias: categoriasActualizadas
      });
    } else {
      catalogo.capacidadTotal = Number(capacidadTotal);
      catalogo.cupoMaximoCamionetas = Number(cupoMaximoCamionetas);
      catalogo.tarifaUnicaHora = tarifaPareja;
      catalogo.costoBoletoPerdido = Number(costoBoletoPerdido);
      catalogo.categorias = categoriasActualizadas;
    }

    await catalogo.save();
    res.json({ mensaje: 'Catálogo actualizado correctamente.', catalogo });
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al actualizar el catálogo.' });
  }
};

// Registrar Entrada de Vehículo
exports.registrarEntrada = async (req, res) => {
  const { placa, tipoVehiculo, dejoLlaves, notasUbicacion } = req.body;
  const placaLimpia = (placa || '').toUpperCase().trim();

  if (placaLimpia.length < 4) {
    return res.status(400).json({ mensaje: 'Ingrese un número de placa válido (mínimo 4 caracteres).' });
  }

  const TIPOS_VALIDOS = ['Automóvil', 'Camioneta', 'Motocicleta'];
  const tipo = tipoVehiculo || 'Automóvil';
  if (!TIPOS_VALIDOS.includes(tipo)) {
    return res.status(400).json({ mensaje: 'Tipo de vehículo no válido.' });
  }

  try {
    // Un operador solo opera si la caja está a su cargo (el administrador puede siempre)
    if (req.usuario.rol !== 'administrador') {
      await turnoParaOperar(req.usuario);
    }

    const existente = await Ticket.findOne({ placa: placaLimpia, estado: 'activo' });
    if (existente) {
      return res.status(400).json({ mensaje: `El vehículo con placa ${placaLimpia} ya cuenta con un registro activo.` });
    }

    const catalogo = await CatalogoTarifa.findOne();
    const maxCamionetas = catalogo?.cupoMaximoCamionetas || 8;
    const capacidadTotal = catalogo?.capacidadTotal || 40;

    // Validar capacidad total del estacionamiento
    const autosActivos = await Ticket.countDocuments({ estado: 'activo' });
    if (autosActivos >= capacidadTotal) {
      return res.status(400).json({
        mensaje: `Estacionamiento lleno (${autosActivos}/${capacidadTotal}). No es posible registrar más entradas hasta que salga un vehículo.`
      });
    }

    // Protocolo de llaves: a partir del 50% de ocupación es obligatorio dejar llaves
    const porcentajeOcupacion = Math.round((autosActivos / capacidadTotal) * 100);
    if (porcentajeOcupacion >= 50 && !dejoLlaves) {
      return res.status(400).json({
        mensaje: `Protocolo de llaves activo (ocupación ${porcentajeOcupacion}%). Es obligatorio recibir las llaves del vehículo en caseta para registrar la entrada.`
      });
    }

    // Validar cupo máximo de camionetas
    if (tipo === 'Camioneta') {
      const camionetasActivas = await Ticket.countDocuments({ estado: 'activo', tipoVehiculo: 'Camioneta' });
      if (camionetasActivas >= maxCamionetas) {
        return res.status(400).json({
          mensaje: `Alerta de cupo: No hay espacios disponibles para más camionetas (límite máximo de ${maxCamionetas} unidades alcanzado).`
        });
      }
    }

    // Cobro parejo de $22 por hora para todos los vehículos
    const tarifaAplicada = catalogo?.tarifaUnicaHora || 22;
    const folioGenerado = 'UT-' + Date.now().toString().slice(-6);

    const nuevoTicket = await Ticket.create({
      folio: folioGenerado,
      placa: placaLimpia,
      tipoVehiculo: tipo,
      tarifaPorHora: tarifaAplicada,
      dejoLlaves: Boolean(dejoLlaves),
      notasUbicacion: notasUbicacion || '',
      operador: req.usuario.id,
      nombreRegistradoPor: req.usuario.nombre || ''
    });

    res.status(201).json({
      mensaje: 'Entrada registrada correctamente. Imprima el boleto físico para entrega en caseta.',
      ticket: nuevoTicket
    });
  } catch (error) {
    if (error instanceof ErrorCaja) return responderErrorCaja(res, error);
    console.error('Error al registrar entrada:', error);
    res.status(500).json({ mensaje: 'Error en el servidor al registrar entrada.' });
  }
};

// Catálogo de Vehículos Activos
exports.obtenerActivos = async (req, res) => {
  try {
    const activos = await Ticket.find({ estado: 'activo' }).select('-comprobanteUrl').sort({ horaEntrada: -1 });
    res.json(activos);
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al consultar vehículos activos.' });
  }
};

// Registrar Salida y Cobro
exports.registrarSalida = async (req, res) => {
  const { metodoPago, boletoPerdido, comprobanteUrl } = req.body;

  try {
    if (!require('mongoose').Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ mensaje: 'Identificador de ticket no válido.' });
    }
    const ticket = await Ticket.findById(req.params.id);
    if (!ticket || ticket.estado === 'pagado') {
      return res.status(400).json({ mensaje: 'El ticket no existe o ya fue liquidado previamente.' });
    }

    const metodo = metodoPago || 'Efectivo';
    if (!['Efectivo', 'Transferencia'].includes(metodo)) {
      return res.status(400).json({ mensaje: 'Método de pago no válido. Solo se acepta Efectivo o Transferencia.' });
    }

    // Validación obligatoria de fotografía del comprobante cuando el pago es por transferencia
    if (metodo === 'Transferencia' && (!comprobanteUrl || comprobanteUrl.trim() === '')) {
      return res.status(400).json({
        mensaje: 'Operación rechazada: Para pagos mediante transferencia es obligatorio capturar y adjuntar la fotografía del comprobante al ticket.'
      });
    }
    if (comprobanteUrl) {
      const errorFoto = validarImagen(comprobanteUrl);
      if (errorFoto) return res.status(400).json({ mensaje: errorFoto });
    }

    // Caja: el cobro se liga al turno abierto (409 si la caja es de otro operador)
    const turno = await turnoParaOperar(req.usuario);

    const catalogo = await CatalogoTarifa.findOne();
    const multaBoleto = catalogo ? catalogo.costoBoletoPerdido : 150;
    // Se respeta la tarifa vigente AL MOMENTO DE LA ENTRADA (guardada en el ticket),
    // aunque el administrador haya cambiado precios después (ej. tarifa de fin de semana).
    const tarifaPareja = ticket.tarifaPorHora || catalogo?.tarifaUnicaHora || 22;

    const ahora = new Date();
    const diferenciaMs = ahora.getTime() - new Date(ticket.horaEntrada).getTime();
    const minutosTranscurridos = Math.max(1, Math.ceil(diferenciaMs / (1000 * 60)));
    const horasACobrar = Math.ceil(minutosTranscurridos / 60);

    let total = horasACobrar * tarifaPareja;
    if (boletoPerdido) {
      total += multaBoleto;
    }

    ticket.horaSalida = ahora;
    ticket.tiempoMinutos = minutosTranscurridos;
    ticket.boletoPerdido = Boolean(boletoPerdido);
    ticket.metodoPago = metodo;
    // Subir la foto ANTES de guardar el cobro: si falla, el cobro no se registra y se puede reintentar
    if (comprobanteUrl) {
      try {
        Object.assign(ticket, await guardarComprobante(comprobanteUrl, ticket.folio));
      } catch (errorSubida) {
        console.error('Error al subir comprobante:', errorSubida.message || errorSubida);
        return res.status(502).json({
          mensaje: 'No se pudo guardar la foto del comprobante (sin conexión con el almacenamiento). El cobro NO se registró; intenta de nuevo.'
        });
      }
    } else {
      ticket.comprobanteUrl = null;
    }
    ticket.totalCobrado = total;
    ticket.estado = 'pagado';

    ticket.turno = turno._id;
    ticket.cobradoPor = req.usuario.id;
    ticket.nombreCobradoPor = req.usuario.nombre || '';

    await ticket.save();

    res.json({
      mensaje: 'Salida y cobro registrados correctamente.',
      ticket
    });
  } catch (error) {
    if (error instanceof ErrorCaja) return responderErrorCaja(res, error);
    console.error('Error en salida:', error);
    res.status(500).json({ mensaje: 'Error al registrar la salida.' });
  }
};

// Corte de caja: ahora es POR TURNO (ver controllers/turnoController.js -> GET /api/turnos/actual).
// Se conserva esta ruta por compatibilidad: devuelve el corte del turno abierto del usuario.
exports.obtenerCorteCaja = (req, res) => require('./turnoController').turnoActual(req, res);

// Foto del comprobante bajo demanda (no se envía en las listas para que carguen rápido)
exports.obtenerComprobante = async (req, res) => {
  if (!require('mongoose').Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ mensaje: 'Identificador de ticket no válido.' });
  }
  try {
    const ticket = await Ticket.findById(req.params.id).select('comprobanteUrl comprobanteId comprobanteFormato cobradoPor turno').lean();
    if (!ticket || (!ticket.comprobanteUrl && !ticket.comprobanteId)) {
      return res.status(404).json({ mensaje: 'Este ticket no tiene comprobante.' });
    }
    if (req.usuario.rol !== 'administrador' && String(ticket.cobradoPor) !== String(req.usuario.id)) {
      return res.status(403).json({ mensaje: 'Solo puedes ver comprobantes de tus propios cobros.' });
    }
    const enlace = enlaceComprobante(ticket);
    if (!enlace) return res.status(503).json({ mensaje: 'El almacenamiento de fotos no está configurado en el servidor.' });
    res.json({ comprobanteUrl: enlace });
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al obtener el comprobante.' });
  }
};
