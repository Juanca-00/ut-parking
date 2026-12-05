require('./ayudantes');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { validarImagen, guardarComprobante, enlaceComprobante, cloudinaryActivo } = require('../services/almacenamiento');

const JPEG = 'data:image/jpeg;base64,' + 'A'.repeat(400);

describe('Fotos de comprobantes', () => {
  test('acepta una imagen JPEG en base64', () => {
    assert.equal(validarImagen(JPEG), null);
  });

  test('rechaza texto que no es imagen', () => {
    assert.match(validarImagen('hola'), /no es una imagen válida/);
  });

  test('rechaza otros tipos de archivo (PDF)', () => {
    assert.match(validarImagen('data:application/pdf;base64,AAAA'), /no es una imagen válida/);
  });

  test('rechaza imágenes de más de 3 MB', () => {
    const enorme = 'data:image/jpeg;base64,' + 'A'.repeat(4.2 * 1024 * 1024);
    assert.match(validarImagen(enorme), /demasiado pesada/);
  });

  test('sin Cloudinary configurado guarda la foto en la base de datos (modo de respaldo)', async () => {
    assert.equal(cloudinaryActivo(), false);
    const campos = await guardarComprobante(JPEG, 'UT-000001');
    assert.equal(campos.comprobanteUrl, JPEG);
    assert.equal(campos.comprobanteId, null);
  });

  test('el enlace de un comprobante en Cloudinary es firmado y privado', () => {
    process.env.CLOUDINARY_URL = 'cloudinary://123456:secreto@demo';
    require('cloudinary').v2.config({ cloud_name: 'demo', api_key: '123456', api_secret: 'secreto' });
    const url = enlaceComprobante({ comprobanteId: 'ut-parking/comprobantes/UT-1', comprobanteFormato: 'jpg' });
    delete process.env.CLOUDINARY_URL;
    assert.match(url, /\/image\/authenticated\/s--[A-Za-z0-9_-]{8}--\//);
  });
});
