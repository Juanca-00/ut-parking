const mongoose = require('mongoose');

/**
 * Turno de caja. Regla del negocio: UNA sola caja y UN solo responsable a la vez.
 * - Empieza cuando el operador inicia sesión (o con el primer cobro del administrador si no hay turno).
 * - Mientras esté abierto, ningún otro operador puede iniciar sesión.
 * - Termina cuando el responsable hace su corte (o el administrador lo cierra a distancia).
 * El corte suma todos los cobros ligados al turno, incluidos los que hizo el administrador.
 */
const TurnoSchema = new mongoose.Schema({
  operador: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', required: true },
  nombreOperador: { type: String, default: '' },
  apertura: { type: Date, default: Date.now },
  cierre: { type: Date, default: null },
  estado: { type: String, enum: ['abierto', 'cerrado'], default: 'abierto' },

  // Fotografía del corte al momento del cierre (los turnos abiertos se calculan en vivo)
  resumen: {
    totalEfectivo: { type: Number, default: 0 },
    totalTransferencia: { type: Number, default: 0 },
    totalIngresos: { type: Number, default: 0 },
    cobros: { type: Number, default: 0 },
    boletosPerdidos: { type: Number, default: 0 }
  },

  efectivoContado: { type: Number, default: null }, // lo que el operador contó físicamente
  diferencia: { type: Number, default: null },      // contado - esperado (negativo = faltante)
  notasCierre: { type: String, default: '' },
  cerradoPor: { type: mongoose.Schema.Types.ObjectId, ref: 'Usuario', default: null },
  nombreCerradoPor: { type: String, default: '' }
}, { timestamps: true });

// UNA sola caja: solo puede existir UN turno abierto en todo el estacionamiento
TurnoSchema.index({ estado: 1 }, { unique: true, partialFilterExpression: { estado: 'abierto' }, name: 'un_solo_turno_abierto' });
TurnoSchema.index({ apertura: -1 });

module.exports = mongoose.model('Turno', TurnoSchema);
