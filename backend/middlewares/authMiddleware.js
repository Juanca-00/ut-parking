const jwt = require('jsonwebtoken');
const Usuario = require('../models/Usuario');

exports.verificarToken = (req, res, next) => {
  const authHeader = req.header('Authorization');

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ mensaje: 'Acceso denegado. Token no proporcionado.' });
  }

  const token = authHeader.split(' ')[1];

  let cifrado;
  try {
    cifrado = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return res.status(401).json({ mensaje: 'Token inválido o sesión expirada.' });
  }

  // Una cuenta desactivada pierde el acceso de inmediato, aunque su token siga vigente
  Usuario.findById(cifrado.id).select('nombre rol activo passwordCambiadaEn').lean()
    .then((usuario) => {
      if (!usuario || usuario.activo === false) {
        return res.status(401).json({ mensaje: 'Tu cuenta fue desactivada o ya no existe.' });
      }
      // Token emitido antes del último cambio de contraseña: la sesión ya no es válida
      if (usuario.passwordCambiadaEn && cifrado.iat < Math.floor(new Date(usuario.passwordCambiadaEn).getTime() / 1000)) {
        return res.status(401).json({ mensaje: 'Tu contraseña cambió. Vuelve a iniciar sesión.' });
      }
      req.usuario = { ...cifrado, nombre: usuario.nombre, rol: usuario.rol };
      next();
    })
    .catch(() => res.status(500).json({ mensaje: 'Error al verificar la sesión.' }));
};

// Autorización por rol. Uso: router.put('/ruta', verificarToken, verificarRol('administrador'), handler)
exports.verificarRol = (...rolesPermitidos) => (req, res, next) => {
  if (!req.usuario || !rolesPermitidos.includes(req.usuario.rol)) {
    return res.status(403).json({
      mensaje: `No tienes permisos para esta acción. Requiere rol: ${rolesPermitidos.join(' o ')}.`
    });
  }
  next();
};
