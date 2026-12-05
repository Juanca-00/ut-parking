require('./ayudantes');
const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { respuesta, reemplazar, consulta } = require('./ayudantes');
const Usuario = require('../models/Usuario');
const { verificarToken, verificarRol } = require('../middlewares/authMiddleware');

let usuarioBD;
let restaurar;
beforeEach(() => {
  usuarioBD = { _id: 'u1', nombre: 'Pablo', rol: 'operador', activo: true, passwordCambiadaEn: null };
  restaurar = reemplazar(Usuario, { findById: () => consulta(usuarioBD) });
});
afterEach(() => restaurar());

/** Pasa una petición por el middleware: devuelve 'pasa' o el código HTTP del rechazo. */
const probarToken = (authHeader) => new Promise((ok) => {
  const res = respuesta();
  res.json = (j) => { ok(res.statusCode); return res; };
  verificarToken({ header: () => authHeader }, res, () => ok('pasa'));
});
const firmar = (extra = {}) => 'Bearer ' + jwt.sign({ id: 'u1', rol: 'operador', ...extra }, process.env.JWT_SECRET);

describe('Autenticación (JWT) y autorización por rol', () => {
  test('sin token: 401', async () => assert.equal(await probarToken(''), 401));
  test('token alterado o firmado con otra clave: 401', async () => {
    assert.equal(await probarToken('Bearer ' + jwt.sign({ id: 'u1' }, 'otra-clave')), 401);
  });
  test('token vencido: 401', async () => {
    assert.equal(await probarToken('Bearer ' + jwt.sign({ id: 'u1', exp: Math.floor(Date.now() / 1000) - 10 }, process.env.JWT_SECRET)), 401);
  });
  test('token válido de usuario activo: pasa', async () => assert.equal(await probarToken(firmar()), 'pasa'));
  test('cuenta desactivada: pierde el acceso aunque su token siga vigente', async () => {
    usuarioBD.activo = false;
    assert.equal(await probarToken(firmar()), 401);
  });
  test('token emitido antes de un cambio de contraseña: 401 (sesión cerrada)', async () => {
    usuarioBD.passwordCambiadaEn = new Date();
    assert.equal(await probarToken(firmar({ iat: Math.floor(Date.now() / 1000) - 60 })), 401);
  });
  test('el rol se toma de la base de datos, no del token (evita escalar privilegios)', async () => {
    const req = { header: () => firmar({ rol: 'administrador' }) };
    await new Promise((ok) => verificarToken(req, respuesta(), ok));
    assert.equal(req.usuario.rol, 'operador');
  });

  const probarRol = (rol) => {
    const res = respuesta();
    let paso = false;
    verificarRol('administrador')({ usuario: { rol } }, res, () => { paso = true; });
    return paso ? 'pasa' : res.statusCode;
  };
  test('ruta de administrador con operador: 403', () => assert.equal(probarRol('operador'), 403));
  test('ruta de administrador con administrador: pasa', () => assert.equal(probarRol('administrador'), 'pasa'));
});
