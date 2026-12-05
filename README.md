# UT Parking

App móvil para operar la caseta de un estacionamiento: entradas, cobros, corte de caja por turno y administración del personal.

- **frontend/**: Ionic 9 + Angular 22 + Capacitor 8 (iPhone / Android / web)
- **backend/**: Node.js + Express 5 + MongoDB Atlas (Mongoose) + JWT

## Reglas del negocio

- Tarifa por hora o fracción, configurable por el administrador. **Cada vehículo paga la tarifa vigente al momento de su entrada**.
- Cupo máximo de camionetas (8 por defecto) con alerta roja al llenarse.
- Al 50 % de ocupación es obligatorio dejar las llaves en caseta.
- Pago en efectivo o transferencia; la transferencia exige foto del comprobante (comprimida antes de enviarse).
- **Una sola caja y un solo responsable**: el turno empieza al iniciar sesión el operador y termina con su corte de caja. Mientras está abierto, ningún otro operador puede entrar. El administrador puede entrar siempre y cerrar un turno a distancia.
- Solo el administrador da de alta al personal. Las contraseñas que asigna son temporales y deben cambiarse en el primer acceso.

## Correr en desarrollo

```powershell
# Terminal 1: backend
cd backend
copy .env.example .env   # y llena los valores reales
npm install
npm run dev              # http://localhost:3000

# Terminal 2: app
cd frontend
npm install
npm start -- --host 0.0.0.0   # http://localhost:4200  (en el celular: http://IP-DE-LA-PC:4200)
```

La primera vez, la pantalla de inicio de sesión ofrece **crear la cuenta del administrador**.

## Herramientas útiles

- `node backend/diagnostico-mongo.js`: diagnostica problemas de conexión con MongoDB Atlas (DNS, puerto, credenciales).
