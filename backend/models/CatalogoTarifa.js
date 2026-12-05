const mongoose = require('mongoose');

const CatalogoTarifaSchema = new mongoose.Schema({
  capacidadTotal: {
    type: Number,
    default: 40,
    required: true
  },
  cupoMaximoCamionetas: {
    type: Number,
    default: 8,
    required: true
  },
  tarifaUnicaHora: {
    type: Number,
    default: 22,
    required: true
  },
  costoBoletoPerdido: {
    type: Number,
    default: 150,
    required: true
  },
  categorias: [
    {
      tipoVehiculo: { type: String, required: true },
      tarifaHora: { type: Number, default: 22, required: true },
      descripcion: { type: String }
    }
  ]
}, {
  timestamps: true
});

module.exports = mongoose.model('CatalogoTarifa', CatalogoTarifaSchema);