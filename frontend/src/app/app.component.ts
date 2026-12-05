import { Component, OnInit, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { LoadingController } from '@ionic/angular/lazy';
import { environment } from '../environments/environment';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
  standalone: false,
})
export class AppComponent implements OnInit {
  private http = inject(HttpClient);
  private loadingCtrl = inject(LoadingController);

  /**
   * En producción el backend vive en el plan gratuito de Render, que se suspende tras un tiempo sin uso.
   * Al abrir la app se le hace una petición de salud y, si tarda, se muestra un aviso mientras despierta.
   */
  async ngOnInit() {
    if (!environment.production) return;

    let aviso: HTMLIonLoadingElement | null = null;
    const temporizador = setTimeout(async () => {
      aviso = await this.loadingCtrl.create({
        message: 'Conectando con el servidor… la primera conexión del día puede tardar hasta un minuto.',
        spinner: 'crescent'
      });
      await aviso.present();
    }, 1500);

    const terminar = () => {
      clearTimeout(temporizador);
      aviso?.dismiss();
    };
    this.http.get(`${environment.apiUrl}/salud`).subscribe({ next: terminar, error: terminar });
  }
}
