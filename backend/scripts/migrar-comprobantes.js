/**
 * Migra a Cloudinary las fotos de comprobantes que están guardadas dentro de MongoDB.
 *
 *   node scripts/migrar-comprobantes.js            -> solo cuenta cuántas hay (no cambia nada)
 *   node scripts/migrar-comprobantes.js --migrar   -> las sube y libera el espacio en MongoDB
 *
 * Es seguro repetirlo: solo procesa tickets que todavía tengan la foto en la base de datos.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
// Igual que en index.js: DNS públicos para resolver la dirección mongodb+srv de Atlas en Windows
if (process.platform === 'win32') require('dns').setServers(['8.8.8.8', '1.1.1.1']);
const mongoose = require('mongoose');
const Ticket = require('../models/Ticket');
const { cloudinaryActivo, guardarComprobante } = require('../services/almacenamiento');

const migrar = process.argv.includes('--migrar');

(async () => {
  if (migrar && !cloudinaryActivo()) {
    console.error('Falta CLOUDINARY_URL en backend/.env (o no se instaló el paquete: npm install).');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });

  const filtro = { comprobanteUrl: { $regex: '^data:image/' } };
  const total = await Ticket.countDocuments(filtro);
  console.log(`Comprobantes guardados dentro de MongoDB: ${total}`);
  if (!migrar || total === 0) {
    if (!migrar && total > 0) console.log('Ejecuta con --migrar para subirlos a Cloudinary.');
    await mongoose.disconnect();
    return;
  }

  let ok = 0;
  let fallidos = 0;
  const cursor = Ticket.find(filtro).select('folio comprobanteUrl').cursor();
  for await (const ticket of cursor) {
    try {
      const campos = await guardarComprobante(ticket.comprobanteUrl, ticket.folio);
      await Ticket.updateOne({ _id: ticket._id }, { $set: campos });
      ok++;
      console.log(`  ✔ ${ticket.folio}`);
    } catch (error) {
      fallidos++;
      console.log(`  ✘ ${ticket.folio}: ${error.message}`);
    }
  }
  console.log(`\nListo: ${ok} migrados, ${fallidos} con error${fallidos ? ' (vuelve a ejecutar para reintentarlos)' : ''}.`);
  await mongoose.disconnect();
})().catch(async (error) => {
  console.error('Error en la migración:', error.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
