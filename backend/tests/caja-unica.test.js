require('./ayudantes');
const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const Turno = require('../models/Turno');
const { turnoParaOperar, turnoAlIniciarSesion, ErrorCaja } = require('../controllers/turnoController');

const pablo = { id: 'u1', nombre: 'Pablo', rol: 'operador' };
const luis = { id: 'u2', nombre: 'Luis', rol: 'operador' };
const admin = { id: 'u9', nombre: 'Juan', rol: 'administrador' };

// Colección simulada: como en MongoDB, solo puede existir UN turno abierto (índice único parcial)
let abierto;
let restaurar;
beforeEach(() => {
  abierto = null;
  restaurar = require('./ayudantes').reemplazar(Turno, {
    findOne: async (q) => (q.estado === 'abierto' ? abierto : null),
    create: async (d) => {
      if (abierto) { const e = new Error('E11000 duplicate key'); e.code = 11000; throw e; }
      abierto = { _id: 't1', operador: d.operador, nombreOperador: d.nombreOperador, apertura: new Date() };
      return abierto;
    }
  });
});
afterEach(() => restaurar());

describe('Caja única: un solo responsable por turno', () => {
  test('el primer operador en iniciar sesión abre el turno', async () => {
    const t = await turnoAlIniciarSesion(pablo);
    assert.equal(t.nombreOperador, 'Pablo');
  });

  test('otro operador NO puede iniciar sesión mientras la caja está ocupada (409)', async () => {
    await turnoAlIniciarSesion(pablo);
    await assert.rejects(turnoAlIniciarSesion(luis), (e) => e instanceof ErrorCaja && e.status === 409 && /Pablo/.test(e.message));
  });

  test('el mismo operador puede volver a entrar (sesión vencida) y conserva su turno', async () => {
    const t1 = await turnoAlIniciarSesion(pablo);
    const t2 = await turnoAlIniciarSesion(pablo);
    assert.equal(t1, t2);
  });

  test('el administrador entra aunque la caja esté ocupada', async () => {
    await turnoAlIniciarSesion(pablo);
    const t = await turnoAlIniciarSesion(admin);
    assert.equal(t.nombreOperador, 'Pablo');
  });

  test('los cobros del administrador se ligan al turno abierto del operador', async () => {
    await turnoAlIniciarSesion(pablo);
    const t = await turnoParaOperar(admin);
    assert.equal(t.nombreOperador, 'Pablo');
  });

  test('un operador con sesión vieja no puede cobrar en la caja de otro', async () => {
    await turnoAlIniciarSesion(pablo);
    await assert.rejects(turnoParaOperar(luis), (e) => e.codigo === 'CAJA_OCUPADA');
  });

  test('si no hay turno, el cobro del administrador abre uno a su nombre', async () => {
    const t = await turnoParaOperar(admin);
    assert.equal(t.nombreOperador, 'Juan');
  });

  test('al cerrarse el turno, el siguiente operador ya puede entrar', async () => {
    await turnoAlIniciarSesion(pablo);
    abierto = null; // corte de caja de Pablo
    const t = await turnoAlIniciarSesion(luis);
    assert.equal(t.nombreOperador, 'Luis');
  });
});
