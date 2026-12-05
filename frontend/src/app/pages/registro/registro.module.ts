import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular/lazy';

import { RegistroPageRoutingModule } from './registro-routing.module';

import { RegistroPage } from './registro.page';
import { AvisoPrivacidadComponent } from '../../components/aviso-privacidad/aviso-privacidad.component';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    RegistroPageRoutingModule,
    AvisoPrivacidadComponent
  ],
  declarations: [RegistroPage]
})
export class RegistroPageModule {}
