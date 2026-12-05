const mongoose = require('mongoose');

const UsuarioSchema = new mongoose.Schema({
  nombre: {
    type: String,
    required: true,
    trim: true,
    minlength: 3,
    maxlength: 60
  },
  correo: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },
  password: {
    type: String,
    required: true,
    minlength: 8
  },
  rol: {
    type: String,
    enum: ['operador', 'administrador'],
    default: 'operador',
    required: true
  },
  // Baja lógica: un empleado que deja de trabajar no puede entrar, pero su historial se conserva
  activo: {
    type: Boolean,
    default: true
  },
  // Contraseña temporal (alta o restablecimiento por el administrador): se exige cambiarla al entrar
  debeCambiarPassword: {
    type: Boolean,
    default: false
  },
  // Al cambiar la contraseña se invalidan los tokens emitidos antes de esta fecha
  passwordCambiadaEn: {
    type: Date,
    default: null
  },
  creadoPor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Usuario',
    default: null
  },
  // LFPDPPP: el titular otorga su consentimiento él mismo.
  // Si el administrador da de alta al usuario, queda pendiente hasta su primer inicio de sesión.
  consentimientoDatos: {
    aceptado: {
      type: Boolean,
      default: false
    },
    fechaAceptacion: {
      type: Date,
      default: null
    },
    versionAviso: {
      type: String,
      default: 'v1.0-2026'
    }
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('Usuario', UsuarioSchema);