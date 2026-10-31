import { config } from '../src/config.js';
import { mailSettings, assertMailReady } from '../src/lib/mail-settings.js';
import nodemailer from 'nodemailer';
import { smtpOptions, smtpError } from '../src/lib/smtp.js';

let transport;
try {
  const settings = mailSettings();
  assertMailReady(settings, { production: config.production });
  console.log(`Transporte seleccionado: ${settings.transport}.`);
  console.log(`Remitente: ${settings.from}`);
  if (process.argv.includes('--verify') && settings.transport !== 'smtp')
    throw new Error('La comprobación de conexión --verify requiere MAIL_TRANSPORT=smtp.');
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
      'El buzón local sigue activo. Para usar Gmail, completa SMTP_USER y SMTP_PASSWORD, y selecciona MAIL_TRANSPORT=smtp. Consulta docs/CORREO_GMAIL.md.',
    );
  } else if (process.argv.includes('--verify')) {
    transport = nodemailer.createTransport(
      smtpOptions(settings, { production: config.production }),
    );
    try {
      await transport.verify();
    } catch (error) {
      throw smtpError(error);
    }
    console.log(
      'Conexión, cifrado requerido y autenticación SMTP comprobados. No se envió ningún correo; la entrega se prueba desde la recuperación de contraseña.',
    );
  } else {
    console.log(
      'Configuración SMTP válida. Ejecuta npm run mail:verify para comprobar la conexión sin enviar correos.',
    );
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  transport?.close();
}
