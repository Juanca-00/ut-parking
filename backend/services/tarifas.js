/**
 * Cálculo del cobro de salida (función pura: sin base de datos, fácil de probar).
 *
 * Reglas del negocio:
 *  - Se cobra por hora o fracción: 1 a 60 min = 1 hora, 61 min = 2 horas, etc. Mínimo 1 hora.
 *  - Se usa la tarifa con la que ENTRÓ el vehículo (tarifaEntrada), no la vigente al salir.
 *  - Si el cliente perdió su boleto se suma la penalización.
 */
function calcularCobro({ horaEntrada, horaSalida = new Date(), tarifaEntrada, tarifaVigente = 22, boletoPerdido = false, multaBoletoPerdido = 150 }) {
  const diferenciaMs = new Date(horaSalida).getTime() - new Date(horaEntrada).getTime();
  const minutos = Math.max(1, Math.ceil(diferenciaMs / 60000));
  const horas = Math.ceil(minutos / 60);
  const tarifa = Number(tarifaEntrada) || Number(tarifaVigente) || 22;
  const total = horas * tarifa + (boletoPerdido ? Number(multaBoletoPerdido) || 0 : 0);
  return { minutos, horas, tarifa, total };
}

module.exports = { calcularCobro };
