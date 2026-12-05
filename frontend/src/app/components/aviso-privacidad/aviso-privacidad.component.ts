import { Component } from '@angular/core';

/**
 * Texto del Aviso de Privacidad (LFPDPPP).
 * Se muestra en la configuración inicial y en el primer inicio de sesión de cada usuario
 * dado de alta por el administrador.
 */
@Component({
  selector: 'app-aviso-privacidad',
  standalone: true,
  template: `
    <article class="aviso-texto">
      <h2>Aviso de privacidad integral</h2>
      <p>
        En cumplimiento con la <strong>Ley Federal de Protección de Datos Personales en Posesión de los
        Particulares (LFPDPPP)</strong>, se pone a tu disposición el presente aviso.
      </p>

      <h3>1. Responsable</h3>
      <p>
        UT Parking (Gestión y Control de Estacionamientos Públicos), con domicilio en Aguascalientes, Ags.,
        México, es responsable del tratamiento y protección de tus datos personales.
      </p>

      <h3>2. Datos que recabamos</h3>
      <p>
        Solo los estrictamente necesarios para operar el sistema: <em>nombre completo, correo electrónico,
        contraseña cifrada y rol asignado</em>. No se recaban datos sensibles ni patrimoniales.
      </p>

      <h3>3. Para qué los usamos</h3>
      <ul>
        <li>Verificar tu identidad y controlar tus permisos (operador o administrador).</li>
        <li>Registrar quién hizo cada entrada, cobro y corte de caja.</li>
        <li>Cumplir con las medidas de seguridad del estacionamiento.</li>
      </ul>

      <h3>4. Transferencias</h3>
      <p>Tus datos no se comparten con terceros ajenos a la administración de UT Parking.</p>

      <h3>5. Derechos ARCO</h3>
      <p>
        Puedes ejercer tus derechos de acceso, rectificación, cancelación u oposición, o revocar tu
        consentimiento, escribiendo a <strong>privacidad&#64;utparking.mx</strong>.
      </p>
    </article>
  `,
  styles: [`
    .aviso-texto {
      max-width: 62ch;
      margin: 0 auto;
      font-family: 'Barlow', -apple-system, 'Segoe UI', Roboto, sans-serif;
      font-size: 1.05rem;
      line-height: 1.65;
      color: #e3e8ef;
    }
    h2 { margin: 0 0 14px; font-size: 1.4rem; line-height: 1.25; color: #ffffff; }
    h3 { margin: 26px 0 6px; font-size: 1.08rem; color: #ffffff; }
    p { margin: 0 0 10px; }
    strong { color: #ffffff; }
    em { color: #ffffff; }
    ul { margin: 0; padding-left: 22px; }
    li { margin-bottom: 6px; }
  `]})
export class AvisoPrivacidadComponent {}
