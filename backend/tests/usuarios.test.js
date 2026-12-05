require('./ayudantes');
const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { llamar, reemplazar, consulta } = require('./ayudantes');
const Usuario = require('../models/Usuario');
const auth = require('../controllers/authController');

let usuarios; // colección simulada
let restaurar = [];
const ADMIN_ID = '64b000000000000000000001';

beforeEach(() => {
  usuarios = [];
  restaurar = [
    reemplazar(Usuario, {
      exists: async (q) => (usuarios.some((u) => u.rol === q.rol) ? { _id: 'x' } : null),
      findOne: async (q) => usuarios.find((u) => u.correo === q.correo) || null,
      findById: (id) => consulta(usuarios.find((u) => String(u._id) === String(id)) || null)
    }),
    reemplazar(Usuario.prototype, {
      save: async function () { usuarios.push(this); return this; }
    })
  ];
});
afterEach(() => restaurar.forEach((r) => r()));

const token = (id, rol) => jwt.sign({ id, rol }, process.env.JWT_SECRET);
const alta = (body, tok) => llamar(auth.registrarUsuario, { body, header: (h) => (h === 'Authorization' && tok ? 'Bearer ' + tok : '') });
const datos = { nombre: 'Pablo Hernández', correo: 'pablo@utparking.mx', password: 'Temporal1' };

describe('Alta de usuarios: solo el administrador', () => {
  test('configuración inicial: sin administrador se permite crear el primero (y siempre como administrador)', async () => {
    const res = await alta({ ...datos, correo: 'admin@utparking.mx', rol: 'operador', consentimientoAceptado: true });
    assert.equal(res.statusCode, 201);
    assert.equal(usuarios[0].rol, 'administrador');
    assert.equal(usuarios[0].consentimientoDatos.aceptado, true);
  });

  test('la configuración inicial exige aceptar el aviso de privacidad', async () => {
    assert.equal((await alta({ ...datos, consentimientoAceptado: false })).statusCode, 400);
  });

  test('con administrador existente, el registro público se rechaza (403)', async () => {
    usuarios.push(new Usuario({ _id: ADMIN_ID, nombre: 'Juan', correo: 'a@x.mx', password: 'h', rol: 'administrador' }));
    assert.equal((await alta(datos)).statusCode, 403);
  });

  test('un operador no puede dar de alta usuarios (403)', async () => {
    usuarios.push(new Usuario({ _id: ADMIN_ID, nombre: 'Juan', correo: 'a@x.mx', password: 'h', rol: 'administrador' }));
    assert.equal((await alta(datos, token('64b000000000000000000002', 'operador'))).statusCode, 403);
  });

  test('el administrador da de alta un operador con contraseña temporal y aviso pendiente', async () => {
    usuarios.push(new Usuario({ _id: ADMIN_ID, nombre: 'Juan', correo: 'a@x.mx', password: 'h', rol: 'administrador' }));
    const res = await alta({ ...datos, rol: 'operador' }, token(ADMIN_ID, 'administrador'));
    assert.equal(res.statusCode, 201);
    const pablo = usuarios.find((u) => u.correo === 'pablo@utparking.mx');
    assert.equal(pablo.rol, 'operador');
    assert.equal(pablo.debeCambiarPassword, true);
    assert.equal(pablo.consentimientoDatos.aceptado, false);
    assert.notEqual(pablo.password, 'Temporal1'); // guardada con hash bcrypt
  });

  test('no permite correos duplicados', async () => {
    usuarios.push(new Usuario({ _id: ADMIN_ID, nombre: 'Juan', correo: 'pablo@utparking.mx', password: 'h', rol: 'administrador' }));
    assert.equal((await alta(datos, token(ADMIN_ID, 'administrador'))).statusCode, 400);
  });
});

describe('Contraseñas', () => {
  test('regla: 8+ caracteres, al menos una letra y un número', () => {
    assert.equal(auth.passwordValida('Caseta2026'), true);
    assert.equal(auth.passwordValida('corta1'), false);
    assert.equal(auth.passwordValida('soloLetras'), false);
    assert.equal(auth.passwordValida('12345678'), false);
  });

  const prepararPablo = async () => {
    const u = new Usuario({ _id: '64b000000000000000000002', nombre: 'Pablo', correo: 'pablo@utparking.mx', password: await bcrypt.hash('Temporal1', 4), rol: 'operador', debeCambiarPassword: true });
    usuarios.push(u);
    return u;
  };
  const cambiar = (u, body) => llamar(auth.cambiarMiPassword, { body, usuario: { id: String(u._id), rol: 'operador' } });

  test('rechaza si la contraseña actual es incorrecta', async () => {
    const u = await prepararPablo();
    assert.equal((await cambiar(u, { passwordActual: 'mal', passwordNueva: 'Nueva2026' })).statusCode, 400);
  });

  test('rechaza una contraseña nueva igual a la actual', async () => {
    const u = await prepararPablo();
    assert.match((await cambiar(u, { passwordActual: 'Temporal1', passwordNueva: 'Temporal1' })).cuerpo.mensaje, /distinta/);
  });

  test('cambio correcto: quita la marca de temporal, registra la fecha y devuelve un token nuevo', async () => {
    const u = await prepararPablo();
    const res = await cambiar(u, { passwordActual: 'Temporal1', passwordNueva: 'Caseta2026' });
    assert.equal(res.statusCode, 200);
    assert.ok(res.cuerpo.token);
    assert.equal(u.debeCambiarPassword, false);
    assert.ok(u.passwordCambiadaEn instanceof Date);
    assert.equal(await bcrypt.compare('Caseta2026', u.password), true);
  });

  test('el administrador restablece la contraseña de un empleado como temporal', async () => {
    const u = await prepararPablo();
    u.debeCambiarPassword = false;
    const res = await llamar(auth.restablecerPassword, { body: { passwordNueva: 'Reset2026x' }, params: { id: String(u._id) }, usuario: { id: ADMIN_ID, rol: 'administrador' } });
    assert.equal(res.statusCode, 200);
    assert.equal(u.debeCambiarPassword, true);
  });
});
