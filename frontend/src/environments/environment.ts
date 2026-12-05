// Desarrollo (ng serve / ionic serve).
// La URL del backend se arma con el mismo host desde el que se abre la app:
//  - En la PC:    http://localhost:4200      -> API en http://localhost:3000/api
//  - En iPhone:   http://192.168.x.x:4200    -> API en http://192.168.x.x:3000/api
// Así no hay que editar nada al probar desde el celular en la misma red Wi-Fi.
export const environment = {
  production: false,
  apiUrl: `http://${window.location.hostname}:3000/api`,
  timeoutMs: 5000 // en la red local el servidor responde de inmediato
};
