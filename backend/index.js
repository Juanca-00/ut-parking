require('dotenv').config();
// En Windows, el DNS por defecto falla al resolver direcciones mongodb+srv de Atlas:
// se usan DNS públicos. En el servidor (Linux/Render) se usa el DNS del sistema.
if (process.platform === 'win32' || process.env.FORZAR_DNS_PUBLICO === 'true') {
  require('dns').setServers(['8.8.8.8', '1.1.1.1']);
}

const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();
app.set('trust proxy', 1); // detrás del proxy HTTPS de Render

// CORS: por defecto se permite cualquier origen (desarrollo). En producción se puede limitar con
// CORS_ORIGINS="capacitor://localhost,ionic://localhost,https://mi-dominio" (separados por coma).
const origenes = (process.env.CORS_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
app.use(cors(origenes.length ? { origin: origenes } : {}));
app.use(express.json({ limit: '10mb' }));

// Conexión a MongoDB con reintentos automáticos.
// Mongoose no reintenta por sí solo si la PRIMERA conexión falla
// (cluster pausado, IP no autorizada, sin internet), así que lo hacemos aquí.
const REINTENTO_MS = 5000;
async function conectarMongo() {
  try {
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 8000 });
    console.log('Conectado exitosamente a MongoDB (ut_parking)');
  } catch (error) {
    console.error(`Error al conectar a MongoDB: ${error.message}`);
    console.error(`Reintentando en ${REINTENTO_MS / 1000} s... (revisa Network Access en Atlas si persiste)`);
    setTimeout(conectarMongo, REINTENTO_MS);
  }
}
conectarMongo();

mongoose.connection.on('disconnected', () => console.warn('Conexión con MongoDB perdida. El driver intentará reconectar...'));
mongoose.connection.on('reconnected', () => console.log('Reconectado a MongoDB.'));

// Salud del servicio (no requiere base de datos): la app la llama al abrir para "despertar"
// el servidor gratuito de Render, que se suspende tras un tiempo sin uso.
app.get('/api/salud', (req, res) => {
  res.json({ ok: true, baseDeDatos: mongoose.connection.readyState === 1 ? 'conectada' : 'conectando' });
});

// Si la base de datos no está disponible, responder de inmediato (503)
// en lugar de dejar la petición colgada 10 segundos.
app.use('/api', (req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      mensaje: 'La base de datos no está disponible en este momento. Intenta de nuevo en unos segundos.'
    });
  }
  next();
});



// Ruta de prueba
app.get('/', (req, res) => {
  res.json({ mensaje: 'API de UT Parking funcionando correctamente' });
});

// Rutas de Autenticación (Sprint 1)
app.use('/api/auth', require('./routes/authRoutes'));

// Rutas de Catálogos, Tickets y Corte de Caja
app.use('/api/tickets', require('./routes/ticketRoutes'));

// Turnos de caja (corte por turno, no por día)
app.use('/api/turnos', require('./routes/turnoRoutes'));

// Levantar el servidor
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);
});