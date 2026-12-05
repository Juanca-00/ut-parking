const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { calcularCobro } = require('../services/tarifas');

const entrada = new Date('2026-12-04T10:00:00-06:00');
const mas = (min) => new Date(entrada.getTime() + min * 60000);

describe('Cálculo de cobro (hora o fracción)', () => {
  test('1 minuto se cobra como 1 hora completa', () => {
    const r = calcularCobro({ horaEntrada: entrada, horaSalida: mas(1), tarifaEntrada: 22 });
    assert.equal(r.horas, 1);
    assert.equal(r.total, 22);
  });

  test('salida en el mismo minuto: mínimo 1 hora', () => {
    assert.equal(calcularCobro({ horaEntrada: entrada, horaSalida: entrada, tarifaEntrada: 22 }).total, 22);
  });

  test('60 minutos exactos = 1 hora', () => {
    assert.equal(calcularCobro({ horaEntrada: entrada, horaSalida: mas(60), tarifaEntrada: 22 }).horas, 1);
  });

  test('61 minutos = 2 horas (fracción)', () => {
    const r = calcularCobro({ horaEntrada: entrada, horaSalida: mas(61), tarifaEntrada: 22 });
    assert.equal(r.horas, 2);
    assert.equal(r.total, 44);
  });

  test('1 h 15 min = 2 horas = $44', () => {
    assert.equal(calcularCobro({ horaEntrada: entrada, horaSalida: mas(75), tarifaEntrada: 22 }).total, 44);
  });

  test('estancia de más de un día (26 h 10 min = 27 horas)', () => {
    const r = calcularCobro({ horaEntrada: entrada, horaSalida: mas(26 * 60 + 10), tarifaEntrada: 22 });
    assert.equal(r.horas, 27);
    assert.equal(r.total, 594);
  });

  test('se respeta la tarifa de ENTRADA aunque la vigente haya cambiado', () => {
    const r = calcularCobro({ horaEntrada: entrada, horaSalida: mas(90), tarifaEntrada: 22, tarifaVigente: 30 });
    assert.equal(r.tarifa, 22);
    assert.equal(r.total, 44);
  });

  test('sin tarifa de entrada (tickets antiguos) usa la vigente', () => {
    assert.equal(calcularCobro({ horaEntrada: entrada, horaSalida: mas(30), tarifaEntrada: null, tarifaVigente: 25 }).total, 25);
  });

  test('boleto perdido suma la penalización configurada', () => {
    const r = calcularCobro({ horaEntrada: entrada, horaSalida: mas(30), tarifaEntrada: 22, boletoPerdido: true, multaBoletoPerdido: 150 });
    assert.equal(r.total, 172);
  });
});
