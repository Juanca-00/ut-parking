const mongoose = require('mongoose');

const TicketSchema = new mongoose.Schema({
  folio: {
    type: String,
    required: true,
    unique: true
  },
  placa: {
    type: String,
    required: true,
    uppercase: true,
    trim: true
  },
  tipoVehiculo: {
    type: String,
    enum: ['Automóvil', 'Camioneta', 'Motocicleta'],
    default: 'Automóvil',
    required: true
  },
  tarifaPorHora: {
    type: Number,
    required: true
  },
  dejoLlaves: {
    type: Boolean,
    default: false
  },
  notasUbicacion: {
    type: String,
    default: ''
  },
  horaEntrada: {
    type: Date,
    default: Date.now
  },
  horaSalida: {
    type: Date,
    default: null
  },
  tiempoMinutos: {
    type: Number,
    default: 0
  },
  boletoPerdido: {
    type: Boolean,
    default: false
  },
  metodoPago: {
    type: String,
    enum: ['Pendiente', 'Efectivo', 'Transferencia'],
    default: 'Pendiente'
  },
  comprobanteUrl: {
    type: String,
    default: null // Aquí se guardará la URL del Servicio en la Nube (Cloudinary)
  },
  totalCobrado: {
    type: Number,
    default: 0
  },
  estado: {
    type: String,
    enum: ['activo', 'pagado'],
    default: 'activo'
  },
  operador: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Usuario',
    required: true
  },
  nombreRegistradoPor: { type: String, default: '' },
  // Quién cobró la salida y en qué turno (base del corte de caja)
  cobradoPor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Usuario',
    default: null
  },
  nombreCobradoPor: { type: String, default: '' },
  turno: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Turno',
    default: null,
    index: true
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('Ticket', TicketSchema);