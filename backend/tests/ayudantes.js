// Utilidades compartidas por las pruebas: respuesta HTTP simulada y reemplazo temporal de métodos.
process.env.JWT_SECRET = 'secreto-de-pruebas';
delete process.env.CLOUDINARY_URL;

// Las pruebas no se conectan a MongoDB: se evita que Mongoose espere para crear índices
const mongoose = require('mongoose');
mongoose.set('autoIndex', false);
mongoose.set('autoCreate', false);
mongoose.set('bufferCommands', false);

/** Respuesta de Express simulada: guarda el status y el JSON enviados. */
function respuesta() {
  const res = { statusCode: 200, cuerpo: null };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (j) => { res.cuerpo = j; return res; };
  return res;
}

/** Ejecuta un controlador async y devuelve la respuesta. */
async function llamar(controlador, req) {
  const res = respuesta();
  await controlador({ body: {}, params: {}, query: {}, header: () => '', ...req }, res);
  return res;
}

/** Reemplaza métodos de un objeto y devuelve una función para restaurarlos. */
function reemplazar(objeto, metodos) {
  const originales = {};
  for (const [nombre, fn] of Object.entries(metodos)) {
    originales[nombre] = objeto[nombre];
    objeto[nombre] = fn;
  }
  return () => Object.assign(objeto, originales);
}

/** Consulta de Mongoose simulada que admite .select().lean() o await directo. */
function consulta(valor) {
  const p = Promise.resolve(valor);
  p.select = () => consulta(valor);
  p.lean = () => Promise.resolve(valor && valor.toObject ? valor.toObject() : valor);
  p.sort = () => consulta(valor);
  return p;
}

module.exports = { respuesta, llamar, reemplazar, consulta };
