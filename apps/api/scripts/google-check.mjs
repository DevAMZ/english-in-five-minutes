import { config } from '../src/config.js';
import { googleClientIdPattern } from '../src/lib/google.js';

if (!config.googleClientId) {
  console.log(
    'Google está pendiente de configuración. El acceso con correo y contraseña sigue disponible.',
  );
  console.log(
    'Completa GOOGLE_CLIENT_ID en apps/api/.env con el ID público de tu cliente OAuth de tipo Aplicación web.',
  );
} else if (!googleClientIdPattern.test(config.googleClientId)) {
  console.error(
    'GOOGLE_CLIENT_ID no tiene el formato esperado: número-identificador.apps.googleusercontent.com.',
  );
  process.exitCode = 1;
} else {
  console.log('ID público de Google configurado. No se necesita un secreto del cliente.');
  console.log(`Origen que debes autorizar en Google: ${config.origin}`);
  console.log(
    'Reinicia el API y prueba el botón desde el navegador. Este diagnóstico local no confirma la autorización real con Google.',
  );
}
