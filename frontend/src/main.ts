import { provideZoneChangeDetection } from '@angular/core';
import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';

import { AppModule } from './app/app.module';

// Angular 21+ arranca sin zone.js por defecto. En apps con NgModule, la detección de cambios con
// zone.js debe pasarse aquí (applicationProviders); dentro del @NgModule se ignora.
// Con zone.js, la pantalla se redibuja sola al llegar las respuestas del servidor.
platformBrowserDynamic().bootstrapModule(AppModule, {
  applicationProviders: [provideZoneChangeDetection({ eventCoalescing: true })]
})
  .catch(err => console.log(err));
