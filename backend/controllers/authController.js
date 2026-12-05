const Usuario = require('../models/Usuario');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { validationResult } = require('express-validator');
const { turnoAlIniciarSesion, verificarCajaDisponible, ErrorCaja } = require('./turnoController');

// ------------------------------------------------------------------ Contraseñas
const PASSWORD_REGLAS = 'La contraseña debe tener al menos 8 caracteres, con al menos una letra y un número.';
const passwordValida = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 128 && /[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(p) && /\d/.test(p);

const firmarToken = (usuario) => jwt.sign(
  { id: usuario._id, nombre: usuario.nombre, rol: usuario.rol },
  process.env.JWT_SECRET,
  { expiresIn: '12h' }
);

// Devuelve el administrador que hace la petición (o null) a partir del header Authorization
async function adminSolicitante(req) {
  const authHeader = req.header('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  try {
    const datos = jwt.verify(authHeader.split(' ')[1], process.env.JWT_SECRET);
    const admin = await Usuario.findById(datos.id).select('rol activo nombre').lean();
    return admin && admin.rol === 'administrador' && admin.activo !== false ? { id: String(admin._id), nombre: admin.nombre } : null;
  } catch (e) {
    return null;
  }
}

// 0. ESTADO DEL SISTEMA (público): ¿falta crear el primer administrador?
exports.estadoSistema = async (req, res) => {
  try {
    const hayAdmin = await Usuario.exists({ rol: 'administrador' });
    res.json({ requiereConfiguracionInicial: !hayAdmin });
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al consultar el estado del sistema.' });
  }
};

// 1. ALTA DE USUARIO
// - Configuración inicial: si NO existe ningún administrador, se permite crear el primero (sin sesión).
// - Después: SOLO un administrador con sesión puede dar de alta operadores o administradores.
exports.registrarUsuario = async (req, res) => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    return res.status(400).json({ errores: errores.array(), mensaje: errores.array()[0]?.msg });
  }

  const { nombre, correo, password, rol, consentimientoAceptado } = req.body;
  if (!passwordValida(password)) {
    return res.status(400).json({ mensaje: PASSWORD_REGLAS });
  }

  try {
    const hayAdmin = await Usuario.exists({ rol: 'administrador' });
    const configuracionInicial = !hayAdmin;
    const admin = configuracionInicial ? null : await adminSolicitante(req);

    if (!configuracionInicial && !admin) {
      return res.status(403).json({ mensaje: 'Solo el administrador puede dar de alta usuarios.' });
    }

    // En la configuración inicial el propio administrador otorga su consentimiento (LFPDPPP)
    if (configuracionInicial && consentimientoAceptado !== true) {
      return res.status(400).json({
        mensaje: 'Debes aceptar el Aviso de Privacidad para crear la cuenta de administrador.'
      });
    }

    const usuarioExistente = await Usuario.findOne({ correo: correo.toLowerCase() });
    if (usuarioExistente) {
      return res.status(400).json({ mensaje: 'El correo electrónico ya está registrado.' });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHasheado = await bcrypt.hash(password, salt);

    const nuevoUsuario = new Usuario({
      nombre,
      correo,
      password: passwordHasheado,
      rol: configuracionInicial ? 'administrador' : (rol === 'administrador' ? 'administrador' : 'operador'),
      creadoPor: admin ? admin.id : null,
      debeCambiarPassword: !configuracionInicial, // la contraseña que asigna el administrador es temporal
      // Alta hecha por el administrador: el empleado acepta el aviso en su primer inicio de sesión
      consentimientoDatos: configuracionInicial
        ? { aceptado: true, fechaAceptacion: new Date(), versionAviso: 'v1.0-2026' }
        : { aceptado: false, fechaAceptacion: null, versionAviso: 'v1.0-2026' }
    });

    await nuevoUsuario.save();

    res.status(201).json({
      mensaje: configuracionInicial
        ? 'Administrador creado. Ya puedes iniciar sesión.'
        : `${nuevoUsuario.rol === 'administrador' ? 'Administrador' : 'Operador'} dado de alta correctamente.`,
      usuario: {
        id: nuevoUsuario._id,
        nombre: nuevoUsuario.nombre,
        correo: nuevoUsuario.correo,
        rol: nuevoUsuario.rol,
        activo: nuevoUsuario.activo
      }
    });
  } catch (error) {
    console.error('Error en registro:', error);
    res.status(500).json({ mensaje: 'Error interno en el servidor al registrar usuario.' });
  }
};

// 2. INGRESO (LOGIN) DE USUARIO
exports.loginUsuario = async (req, res) => {
  const errores = validationResult(req);
  if (!errores.isEmpty()) {
    return res.status(400).json({ errores: errores.array() });
  }

  const { correo, password } = req.body;

  try {
    // Buscar usuario por correo
    const usuario = await Usuario.findOne({ correo: correo.toLowerCase() });
    if (!usuario) {
      return res.status(401).json({ mensaje: 'Credenciales inválidas (correo o contraseña incorrectos).' });
    }

    // Verificar integridad de la contraseña comparando el Hash
    const passwordValido = await bcrypt.compare(password, usuario.password);
    if (!passwordValido) {
      return res.status(401).json({ mensaje: 'Credenciales inválidas (correo o contraseña incorrectos).' });
    }

    if (usuario.activo === false) {
      return res.status(403).json({ mensaje: 'Tu cuenta está desactivada. Contacta al administrador.' });
    }

    // Regla de caja única: un operador solo entra si la caja está libre o ya es suya.
    // Al entrar se abre su turno (si ya aceptó el aviso de privacidad). El administrador entra siempre.
    const datosUsuario = { id: String(usuario._id), nombre: usuario.nombre, rol: usuario.rol };
    const requiereConsentimiento = !usuario.consentimientoDatos?.aceptado;
    // El turno no se abre hasta que acepte el aviso y cambie su contraseña temporal
    // (si sale sin terminar esos pasos, no deja la caja bloqueada a su nombre)
    const pasosPendientes = requiereConsentimiento || Boolean(usuario.debeCambiarPassword);
    let turno = null;
    try {
      if (pasosPendientes) {
        await verificarCajaDisponible(datosUsuario);
      } else {
        turno = await turnoAlIniciarSesion(datosUsuario);
      }
    } catch (error) {
      if (error instanceof ErrorCaja) {
        return res.status(error.status).json({ mensaje: error.message, codigo: error.codigo });
      }
      throw error;
    }

    // Generar JSON Web Token (JWT) con el rol para autorización
    const payload = {
      id: usuario._id,
      nombre: usuario.nombre,
      rol: usuario.rol
    };

    const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '12h' }); // Los turnos reales pueden pasar de 8 h

    res.json({
      mensaje: 'Inicio de sesión exitoso',
      token,
      usuario: {
        id: usuario._id,
        nombre: usuario.nombre,
        correo: usuario.correo,
        rol: usuario.rol
      },
      turno,
      requiereConsentimiento,
      debeCambiarPassword: Boolean(usuario.debeCambiarPassword)
    });
  } catch (error) {
    console.error('Error en login:', error);
    res.status(500).json({ mensaje: 'Error interno en el servidor al iniciar sesión.' });
  }
};

// 3. CONSENTIMIENTO (primer inicio de sesión de un usuario dado de alta por el administrador)
exports.aceptarConsentimiento = async (req, res) => {
  try {
    const usuario = await Usuario.findById(req.usuario.id);
    if (!usuario) return res.status(404).json({ mensaje: 'Usuario no encontrado.' });
    if (!usuario.consentimientoDatos?.aceptado) {
      usuario.consentimientoDatos = { aceptado: true, fechaAceptacion: new Date(), versionAviso: 'v1.0-2026' };
      await usuario.save();
    }
    const datosUsuario = { id: String(usuario._id), nombre: usuario.nombre, rol: usuario.rol };
    let turno = null;
    if (usuario.debeCambiarPassword) {
      await verificarCajaDisponible(datosUsuario); // falta cambiar la contraseña temporal
    } else {
      turno = await turnoAlIniciarSesion(datosUsuario);
    }
    res.json({ mensaje: 'Consentimiento registrado.', turno });
  } catch (error) {
    if (error instanceof ErrorCaja) return res.status(error.status).json({ mensaje: error.message, codigo: error.codigo });
    console.error('Error en consentimiento:', error);
    res.status(500).json({ mensaje: 'Error al registrar el consentimiento.' });
  }
};

// 4. LISTA DE PERSONAL (administrador)
exports.listarUsuarios = async (req, res) => {
  try {
    const usuarios = await Usuario.find()
      .select('nombre correo rol activo debeCambiarPassword consentimientoDatos.aceptado createdAt')
      .sort({ activo: -1, rol: 1, nombre: 1 })
      .lean();
    res.json(usuarios);
  } catch (error) {
    res.status(500).json({ mensaje: 'Error al consultar el personal.' });
  }
};

// 5. ACTIVAR / DESACTIVAR (administrador). Baja lógica: se conserva el historial.
exports.cambiarEstadoUsuario = async (req, res) => {
  const { activo } = req.body;
  if (typeof activo !== 'boolean') {
    return res.status(400).json({ mensaje: 'Indica si la cuenta queda activa (true) o desactivada (false).' });
  }
  if (!require('mongoose').Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ mensaje: 'Identificador de usuario no válido.' });
  }
  if (String(req.params.id) === String(req.usuario.id)) {
    return res.status(400).json({ mensaje: 'No puedes desactivar tu propia cuenta.' });
  }
  try {
    const usuario = await Usuario.findById(req.params.id);
    if (!usuario) return res.status(404).json({ mensaje: 'Usuario no encontrado.' });

    if (!activo) {
      const Turno = require('../models/Turno');
      const tieneCaja = await Turno.exists({ estado: 'abierto', operador: usuario._id });
      if (tieneCaja) {
        return res.status(400).json({ mensaje: `${usuario.nombre} tiene la caja abierta. Cierra su turno antes de desactivarlo.` });
      }
      if (usuario.rol === 'administrador') {
        const adminsActivos = await Usuario.countDocuments({ rol: 'administrador', activo: { $ne: false } });
        if (adminsActivos <= 1) {
          return res.status(400).json({ mensaje: 'Debe quedar al menos un administrador activo.' });
        }
      }
    }

    usuario.activo = activo;
    await usuario.save();
    res.json({ mensaje: activo ? `${usuario.nombre} puede volver a entrar.` : `${usuario.nombre} ya no podrá iniciar sesión.`, activo });
  } catch (error) {
    console.error('Error al cambiar estado de usuario:', error);
    res.status(500).json({ mensaje: 'Error al actualizar el usuario.' });
  }
};


// 6. CAMBIAR MI CONTRASEÑA (cualquier usuario con sesión)
// Devuelve un token nuevo: las demás sesiones de la cuenta dejan de funcionar.
exports.cambiarMiPassword = async (req, res) => {
  const { passwordActual, passwordNueva } = req.body;
  if (!passwordActual || !passwordNueva) {
    return res.status(400).json({ mensaje: 'Escribe tu contraseña actual y la nueva.' });
  }
  if (!passwordValida(passwordNueva)) {
    return res.status(400).json({ mensaje: PASSWORD_REGLAS });
  }
  try {
    const usuario = await Usuario.findById(req.usuario.id);
    if (!usuario) return res.status(404).json({ mensaje: 'Usuario no encontrado.' });

    const eraTemporal = Boolean(usuario.debeCambiarPassword);
    const actualCorrecta = await bcrypt.compare(passwordActual, usuario.password);
    if (!actualCorrecta) {
      return res.status(400).json({ mensaje: 'La contraseña actual no es correcta.' });
    }
    if (await bcrypt.compare(passwordNueva, usuario.password)) {
      return res.status(400).json({ mensaje: 'La nueva contraseña debe ser distinta a la actual.' });
    }
    if (passwordNueva.toLowerCase().includes(usuario.correo.split('@')[0].toLowerCase())) {
      return res.status(400).json({ mensaje: 'La contraseña no debe contener tu correo.' });
    }

    usuario.password = await bcrypt.hash(passwordNueva, await bcrypt.genSalt(10));
    usuario.debeCambiarPassword = false;
    usuario.passwordCambiadaEn = new Date();

    // Primer acceso con contraseña temporal: al terminar, el operador toma la caja.
    // Se valida ANTES de guardar para no dejar la contraseña cambiada si la caja es de otro.
    let turno = null;
    const datosUsuario = { id: String(usuario._id), nombre: usuario.nombre, rol: usuario.rol };
    if (eraTemporal && usuario.consentimientoDatos?.aceptado) {
      await verificarCajaDisponible(datosUsuario);
    }
    await usuario.save();
    if (eraTemporal && usuario.consentimientoDatos?.aceptado) {
      turno = await turnoAlIniciarSesion(datosUsuario);
    }

    res.json({ mensaje: 'Contraseña actualizada. Se cerraron tus otras sesiones.', token: firmarToken(usuario), turno });
  } catch (error) {
    if (error instanceof ErrorCaja) return res.status(error.status).json({ mensaje: error.message, codigo: error.codigo });
    console.error('Error al cambiar contraseña:', error);
    res.status(500).json({ mensaje: 'Error al cambiar la contraseña.' });
  }
};

// 7. RESTABLECER CONTRASEÑA DE OTRO USUARIO (administrador)
// Queda como temporal: el empleado deberá cambiarla al entrar. Sus sesiones abiertas se cierran.
exports.restablecerPassword = async (req, res) => {
  const { passwordNueva } = req.body;
  if (!require('mongoose').Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ mensaje: 'Identificador de usuario no válido.' });
  }
  if (String(req.params.id) === String(req.usuario.id)) {
    return res.status(400).json({ mensaje: 'Para tu propia cuenta usa "Cambiar contraseña".' });
  }
  if (!passwordValida(passwordNueva)) {
    return res.status(400).json({ mensaje: PASSWORD_REGLAS });
  }
  try {
    const usuario = await Usuario.findById(req.params.id);
    if (!usuario) return res.status(404).json({ mensaje: 'Usuario no encontrado.' });

    usuario.password = await bcrypt.hash(passwordNueva, await bcrypt.genSalt(10));
    usuario.debeCambiarPassword = true;
    usuario.passwordCambiadaEn = new Date();
    await usuario.save();

    res.json({ mensaje: `Contraseña temporal asignada a ${usuario.nombre}. Deberá cambiarla al iniciar sesión.` });
  } catch (error) {
    console.error('Error al restablecer contraseña:', error);
    res.status(500).json({ mensaje: 'Error al restablecer la contraseña.' });
  }
};


// Exportado para pruebas automatizadas
exports.passwordValida = passwordValida;
