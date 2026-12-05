import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { IonicModule } from '@ionic/angular/lazy';

import { LoginPageRoutingModule } from './login-routing.module';

import { LoginPage } from './login.page';
import { CambiarPasswordComponent } from '../../components/cambiar-password/cambiar-password.component';
import { AvisoPrivacidadComponent } from '../../components/aviso-privacidad/aviso-privacidad.component';

@NgModule({
  imports: [
    CommonModule,
    FormsModule,
    IonicModule,
    LoginPageRoutingModule,
    AvisoPrivacidadComponent,
    CambiarPasswordComponent
  ],
  declarations: [LoginPage]
})
export class LoginPageModule {}
