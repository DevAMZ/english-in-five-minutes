import { config } from '../src/config.js';
import { mailSettings, assertMailReady } from '../src/lib/mail-settings.js';

try {
  const settings = mailSettings();
  assertMailReady(settings, { production: config.production });
  console.log(`Transporte seleccionado: ${settings.transport}.`);
  console.log(`Remitente: ${settings.from}`);
  if (settings.transport === 'resend') {
    console.log(
      'La clave está configurada. Esta comprobación es local: no envía correos ni confirma la autorización con Resend.',
    );
    if (settings.from.toLowerCase().includes('@resend.dev'))
      console.log(
        'Remitente de prueba: Resend solo entrega a la dirección con la que registraste tu cuenta.',
      );
  } else if (settings.transport === 'file') {
    console.log(
      'El buzón local sigue activo. Para usar Resend, configura su clave, el remitente y MAIL_TRANSPORT=resend.',
    );
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
