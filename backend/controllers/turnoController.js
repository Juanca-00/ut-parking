const mongoose = require('mongoose');
const Turno = require('../models/Turno');
const Ticket = require('../models/Ticket');

const redondear = (n) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------- Helpers

const formatoFecha = (d) => new Date(d).toLocaleString('es-MX', {
  timeZone: 'America/Mexico_City', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit'
});

/** Error con código HTTP para responder desde los controladores. */
class ErrorCaja extends Error {
  constructor(status, mensaje, codigo) { super(mensaje); this.status = status; this.codigo = codigo; }
}

const turnoAbierto = () => Turno.findOne({ estado: 'abierto' });

function mensajeCajaOcupada(turno) {
  return `La caja está a cargo de ${turno.nombreOperador || 'otro operador'} (desde ${formatoFecha(turno.apertura)}). ` +
    'Debe hacer su corte de caja antes de que puedas entrar, o pide al administrador que cierre ese turno.';
}

async function crearTurno(usuario) {
  try {
    return await Turno.create({ operador: usuario.id, nombreOperador: usuario.nombre || '' });
  } catch (error) {
    // 11000 = alguien abrió un turno al mismo tiempo (índice único): usar el que ya existe
    if (error.code === 11000) return turnoAbierto();
    throw error;
  }
}

/**
 * Turno al que se ligan las operaciones de caja del usuario.
 * - Hay turno abierto y es del usuario (o el usuario es administrador): se usa ese.
 * - Hay turno abierto de OTRO operador y el usuario es operador: error 409 (caja ocupada).
 * - No hay turno abierto: se abre uno a nombre del usuario.
 */
async function turnoParaOperar(usuario) {
  const abierto = await turnoAbierto();
  if (abierto) {
    if (usuario.rol === 'administrador' || String(abierto.operador) === String(usuario.id)) return abierto;
    throw new ErrorCaja(409, mensajeCajaOcupada(abierto), 'CAJA_OCUPADA');
  }
  const nuevo = await crearTurno(usuario);
  if (usuario.rol !== 'administrador' && String(nuevo.operador) !== String(usuario.id)) {
    throw new ErrorCaja(409, mensajeCajaOcupada(nuevo), 'CAJA_OCUPADA');
  }
  return nuevo;
}

/**
 * Para el login de un OPERADOR: si la caja está libre le abre su turno;
 * si es suya (p. ej. se le venció la sesión) lo deja continuar; si es de otro, lo rechaza.
 */
async function turnoAlIniciarSesion(usuario) {
  if (usuario.rol === 'administrador') return turnoAbierto(); // el admin entra siempre
  return turnoParaOperar(usuario);
}

/** Suma los cobros de un turno. */
async function calcularResumen(turnoId) {
  const [r] = await Ticket.aggregate([
    { $match: { turno: new mongoose.Types.ObjectId(String(turnoId)), estado: 'pagado' } },
    {
      $group: {
        _id: null,
        totalIngresos: { $sum: '$totalCobrado' },
        totalEfectivo: { $sum: { $cond: [{ $eq: ['$metodoPago', 'Efectivo'] }, '$totalCobrado', 0] } },
        totalTransferencia: { $sum: { $cond: [{ $eq: ['$metodoPago', 'Transferencia'] }, '$totalCobrado', 0] } },
        cobros: { $sum: 1 },
        boletosPerdidos: { $sum: { $cond: ['$boletoPerdido', 1, 0] } }
      }
    }
  ]);
  return {
    totalIngresos: redondear(r?.totalIngresos || 0),
    totalEfectivo: redondear(r?.totalEfectivo || 0),
    totalTransferencia: redondear(r?.totalTransferencia || 0),
    cobros: r?.cobros || 0,
    boletosPerdidos: r?.boletosPerdidos || 0
  };
}

/** Cobros de un turno SIN la foto (las fotos se piden aparte, bajo demanda). */
async function listarCobros(turnoId) {
  const cobros = await Ticket.find({ turno: turnoId, estado: 'pagado' })
    .select('-comprobanteUrl -comprobanteId -comprobanteFormato')
    .sort({ horaSalida: -1 })
    .lean();
  // Marcar cuáles tienen comprobante sin enviar la imagen
  const conFoto = await Ticket.find({
    turno: turnoId,
    estado: 'pagado',
    $or: [{ comprobanteUrl: { $nin: [null, ''] } }, { comprobanteId: { $nin: [null, ''] } }]
  })
    .select('_id').lean();
  const idsConFoto = new Set(conFoto.map(t => String(t._id)));
  return cobros.map(t => ({ ...t, tieneComprobante: idsConFoto.has(String(t._id)) }));
}

async function cerrar(turno, usuarioQueCierra, efectivoContado, notas) {
  const resumen = await calcularResumen(turno._id);
  turno.resumen = resumen;
  turno.cierre = new Date();
  turno.estado = 'cerrado';
  turno.cerradoPor = usuarioQueCierra.id;
  turno.nombreCerradoPor = usuarioQueCierra.nombre || '';
  turno.notasCierre = (notas || '').toString().trim().slice(0, 300);
  if (efectivoContado !== undefined && efectivoContado !== null && efectivoContado !== '') {
    turno.efectivoContado = redondear(Number(efectivoContado));
    turno.diferencia = redondear(turno.efectivoContado - resumen.totalEfectivo);
  }
  await turno.save();
  return turno;
}

function validarEfectivo(efectivoContado) {
  if (efectivoContado === undefined || efectivoContado === null || efectivoContado === '') return null;
  const n = Number(efectivoContado);
  if (!Number.isFinite(n) || n < 0) return 'El efectivo contado debe ser un número mayor o igual a 0.';
  return null;
}

exports.turnoParaOperar = turnoParaOperar;
exports.turnoAlIniciarSesion = turnoAlIniciarSesion;

/** Lanza 409 si la caja está a cargo de OTRO operador (no abre nada). Para el administrador no aplica. */
exports.verificarCajaDisponible = async (usuario) => {
  if (usuario.rol === 'administrador') return;
  const abierto = await turnoAbierto();
  if (abierto && String(abierto.operador) !== String(usuario.id)) {
    throw new ErrorCaja(409, mensajeCajaOcupada(abierto), 'CAJA_OCUPADA');
  }
};
exports.ErrorCaja = ErrorCaja;

// ---------------------------------------------------------------- Endpoints

// GET /api/turnos/actual -> turno abierto de la caja con su corte en vivo (o turno: null).
// El operador solo lo ve si es suyo; el administrador ve el de quien tenga la caja.
exports.turnoActual = async (req, res) => {
  try {
    const turno = await Turno.findOne({ estado: 'abierto' }).lean();
    const esMio = turno && String(turno.operador) === String(req.usuario.id);
    if (!turno || (!esMio && req.usuario.rol !== 'administrador')) {
      return res.json({ turno: null, resumen: null, cobros: [], esMio: false });
    }
    const [resumen, cobros] = await Promise.all([calcularResumen(turno._id), listarCobros(turno._id)]);
    res.json({ turno, resumen, cobros, esMio });
  } catch (error) {
    console.error('Error turno actual:', error);
    res.status(500).json({ mensaje: 'Error al consultar el turno actual.' });
  }
};

// POST /api/turnos/abrir
exports.abrirTurno = async (req, res) => {
  try {
    const turno = await turnoParaOperar(req.usuario);
    res.status(201).json({ mensaje: 'Turno iniciado.', turno });
  } catch (error) {
    if (error instanceof ErrorCaja) return res.status(error.status).json({ mensaje: error.message, codigo: error.codigo });
    console.error('Error al abrir turno:', error);
    res.status(500).json({ mensaje: 'Error al iniciar el turno.' });
  }
};

// POST /api/turnos/cerrar  { efectivoContado?, notas? } -> cierra el turno propio
exports.cerrarMiTurno = async (req, res) => {
  const errorValidacion = validarEfectivo(req.body.efectivoContado);
  if (errorValidacion) return res.status(400).json({ mensaje: errorValidacion });
  try {
    const turno = await Turno.findOne({ estado: 'abierto' });
    if (!turno) return res.status(400).json({ mensaje: 'No hay un turno abierto.' });
    if (String(turno.operador) !== String(req.usuario.id) && req.usuario.rol !== 'administrador') {
      return res.status(403).json({ mensaje: 'Solo el responsable de la caja o el administrador pueden cerrar este turno.' });
    }
    const cerrado = await cerrar(turno, req.usuario, req.body.efectivoContado, req.body.notas);
    res.json({ mensaje: 'Turno cerrado correctamente.', turno: cerrado });
  } catch (error) {
    console.error('Error al cerrar turno:', error);
    res.status(500).json({ mensaje: 'Error al cerrar el turno.' });
  }
};

// POST /api/turnos/:id/cerrar (solo administrador): cerrar el turno de un operador que se fue sin cerrarlo
exports.cerrarTurnoPorId = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ mensaje: 'Identificador de turno no válido.' });
  }
  const errorValidacion = validarEfectivo(req.body.efectivoContado);
  if (errorValidacion) return res.status(400).json({ mensaje: errorValidacion });
  try {
    const turno = await Turno.findById(req.params.id);
    if (!turno) return res.status(404).json({ mensaje: 'Turno no encontrado.' });
    if (turno.estado === 'cerrado') return res.status(400).json({ mensaje: 'Este turno ya está cerrado.' });
    const cerrado = await cerrar(turno, req.usuario, req.body.efectivoContado, req.body.notas);
    res.json({ mensaje: 'Turno cerrado por el administrador.', turno: cerrado });
  } catch (error) {
    console.error('Error al cerrar turno por id:', error);
    res.status(500).json({ mensaje: 'Error al cerrar el turno.' });
  }
};

// GET /api/turnos -> administrador: todos; operador: solo los suyos. Abiertos con resumen en vivo.
exports.listarTurnos = async (req, res) => {
  try {
    const filtro = req.usuario.rol === 'administrador' ? {} : { operador: req.usuario.id };
    const limite = Math.min(Number(req.query.limite) || 30, 100);
    const turnos = await Turno.find(filtro).sort({ apertura: -1 }).limit(limite).lean();
    for (const t of turnos) {
      if (t.estado === 'abierto') t.resumen = await calcularResumen(t._id);
    }
    res.json(turnos);
  } catch (error) {
    console.error('Error al listar turnos:', error);
    res.status(500).json({ mensaje: 'Error al consultar los turnos.' });
  }
};

// GET /api/turnos/:id/cobros -> detalle de un turno (operador: solo los suyos)
exports.cobrosDeTurno = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ mensaje: 'Identificador de turno no válido.' });
  }
  try {
    const turno = await Turno.findById(req.params.id).lean();
    if (!turno) return res.status(404).json({ mensaje: 'Turno no encontrado.' });
    if (req.usuario.rol !== 'administrador' && String(turno.operador) !== String(req.usuario.id)) {
      return res.status(403).json({ mensaje: 'No puedes consultar turnos de otros operadores.' });
    }
    res.json({ turno, cobros: await listarCobros(turno._id) });
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al consultar los cobros del turno.' });
  }
};
