// Producción (app nativa en el iPhone / build con Capacitor).
// Dentro de la app nativa "localhost" es el propio teléfono, por eso se usa el backend publicado en Render (HTTPS).
// Si Render asignó otra URL a tu servicio, cámbiala aquí.
export const environment = {
  production: true,
  apiUrl: 'https://ut-parking-api.onrender.com/api',
  timeoutMs: 15000 // por internet móvil se da más margen que en la red local
};
