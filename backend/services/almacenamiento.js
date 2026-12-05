/**
 * Almacenamiento de fotos de comprobantes.
 *
 * - Con CLOUDINARY_URL en el .env: la foto se sube a Cloudinary como PRIVADA (type "authenticated")
 *   y en MongoDB solo se guarda su identificador. Para verla se genera un enlace firmado.
 * - Sin CLOUDINARY_URL (p. ej. otra PC de desarrollo): se guarda la imagen en la base de datos
 *   como antes (data URL), para que nada se rompa.
 */
let cloudinary = null;
try {
  // El SDK lee CLOUDINARY_URL del entorno al cargarse (dotenv ya se cargó en index.js)
  cloudinary = require('cloudinary').v2;
  cloudinary.config({ secure: true });
} catch (e) {
  cloudinary = null; // paquete no instalado: se usa el modo de respaldo
}

const CARPETA = 'ut-parking/comprobantes';
const MAX_BYTES = 3 * 1024 * 1024; // la app ya comprime a ~50-150 KB; 3 MB es un límite holgado
const PATRON_IMAGEN = /^data:image\/(jpeg|jpg|png|webp|heic);base64,[A-Za-z0-9+/=]+$/;

const cloudinaryActivo = () => Boolean(cloudinary && process.env.CLOUDINARY_URL);

/** Devuelve un mensaje de error si la foto no es válida, o null si está bien. */
function validarImagen(dataUrl) {
  if (typeof dataUrl !== 'string' || !PATRON_IMAGEN.test(dataUrl)) {
    return 'La foto del comprobante no es una imagen válida. Tómala de nuevo.';
  }
  const bytes = Math.floor((dataUrl.length - dataUrl.indexOf(',') - 1) * 3 / 4);
  if (bytes > MAX_BYTES) {
    return 'La foto del comprobante es demasiado pesada. Tómala de nuevo.';
  }
  return null;
}

/**
 * Guarda la foto y devuelve los campos a asignar al ticket:
 *   { comprobanteId, comprobanteFormato, comprobanteUrl: null }   (Cloudinary)
 *   { comprobanteUrl: dataUrl }                                   (respaldo en BD)
 */
async function guardarComprobante(dataUrl, folio) {
  if (!cloudinaryActivo()) {
    return { comprobanteUrl: dataUrl, comprobanteId: null, comprobanteFormato: null };
  }
  const resultado = await cloudinary.uploader.upload(dataUrl, {
    folder: CARPETA,
    public_id: `${folio}-${Date.now()}`,
    type: 'authenticated',
    resource_type: 'image',
    overwrite: false,
    timeout: 20000
  });
  return {
    comprobanteId: resultado.public_id,
    comprobanteFormato: resultado.format,
    comprobanteUrl: null
  };
}

/** Enlace para mostrar la foto de un ticket (firmado si está en Cloudinary). */
function enlaceComprobante(ticket) {
  if (ticket.comprobanteId) {
    if (!cloudinary) return null;
    return cloudinary.url(ticket.comprobanteId, {
      type: 'authenticated',
      resource_type: 'image',
      format: ticket.comprobanteFormato || 'jpg',
      sign_url: true,
      secure: true
    });
  }
  return ticket.comprobanteUrl || null;
}

module.exports = { cloudinaryActivo, validarImagen, guardarComprobante, enlaceComprobante };
