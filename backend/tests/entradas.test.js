require('./ayudantes');
const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { llamar, reemplazar } = require('./ayudantes');
const Ticket = require('../models/Ticket');
const Turno = require('../models/Turno');
const CatalogoTarifa = require('../models/CatalogoTarifa');
const { registrarEntrada } = require('../controllers/ticketController');

const admin = { id: '64b000000000000000000009', nombre: 'Juan', rol: 'administrador' };
let estado; // ocupación simulada
let restaurar = [];

beforeEach(() => {
  estado = { activos: 0, camionetas: 0, creados: [] };
  restaurar = [
    reemplazar(CatalogoTarifa, { findOne: async () => ({ capacidadTotal: 40, cupoMaximoCamionetas: 8, tarifaUnicaHora: 22 }) }),
    reemplazar(Turno, { findOne: async () => null }),
    reemplazar(Ticket, {
      findOne: async (q) => (q.placa === 'DUP-123' ? { _id: 'x' } : null),
      countDocuments: async (q) => (q.tipoVehiculo === 'Camioneta' ? estado.camionetas : estado.activos),
      create: async (d) => { estado.creados.push(d); return d; }
    })
  ];
});
afterEach(() => restaurar.forEach((r) => r()));

const entrar = (body) => llamar(registrarEntrada, { body, usuario: admin });

describe('Registro de entrada: reglas de capacidad, camionetas y llaves', () => {
  test('registra un automóvil con la tarifa vigente y el nombre de quien registró', async () => {
    const res = await entrar({ placa: 'abc-123', tipoVehiculo: 'Automóvil' });
    assert.equal(res.statusCode, 201);
    assert.equal(estado.creados[0].placa, 'ABC-123');
    assert.equal(estado.creados[0].tarifaPorHora, 22);
    assert.equal(estado.creados[0].nombreRegistradoPor, 'Juan');
  });

  test('rechaza placas de menos de 4 caracteres', async () => {
    assert.equal((await entrar({ placa: 'AB' })).statusCode, 400);
  });

  test('rechaza un tipo de vehículo inexistente', async () => {
    assert.equal((await entrar({ placa: 'ABC-123', tipoVehiculo: 'Avión' })).statusCode, 400);
  });

  test('no permite dos registros activos de la misma placa', async () => {
    const res = await entrar({ placa: 'DUP-123' });
    assert.equal(res.statusCode, 400);
    assert.match(res.cuerpo.mensaje, /ya cuenta con un registro activo/);
  });

  test('bloquea la 9.ª camioneta (cupo máximo de 8)', async () => {
    estado.camionetas = 8;
    const res = await entrar({ placa: 'VAN-001', tipoVehiculo: 'Camioneta', dejoLlaves: true });
    assert.equal(res.statusCode, 400);
    assert.match(res.cuerpo.mensaje, /límite máximo de 8/);
  });

  test('con 50 % de ocupación exige dejar las llaves', async () => {
    estado.activos = 20; // 20 de 40
    const res = await entrar({ placa: 'ABC-124', dejoLlaves: false });
    assert.equal(res.statusCode, 400);
    assert.match(res.cuerpo.mensaje, /Protocolo de llaves/);
  });

  test('con 50 % de ocupación acepta la entrada si dejó las llaves', async () => {
    estado.activos = 20;
    assert.equal((await entrar({ placa: 'ABC-125', dejoLlaves: true })).statusCode, 201);
  });

  test('con 49 % de ocupación las llaves son opcionales', async () => {
    estado.activos = 19;
    assert.equal((await entrar({ placa: 'ABC-126', dejoLlaves: false })).statusCode, 201);
  });

  test('estacionamiento lleno (40/40) rechaza cualquier entrada', async () => {
    estado.activos = 40;
    const res = await entrar({ placa: 'ABC-127', dejoLlaves: true });
    assert.equal(res.statusCode, 400);
    assert.match(res.cuerpo.mensaje, /Estacionamiento lleno/);
  });
});
