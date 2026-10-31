import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../src/config.js';
import { mailSettings } from '../src/lib/mail-settings.js';

if (config.production) throw new Error('El buzón local solo está disponible en desarrollo.');
const { transport } = mailSettings();
if (transport !== 'file') {
  console.log(
    transport === 'resend'
      ? 'Resend está seleccionado. Revisa la bandeja del destinatario y los registros en https://resend.com/emails; no se generan archivos .eml.'
      : 'SMTP está seleccionado. Revisa la bandeja del servidor configurado; no se generan archivos .eml.',
  );
  process.exit(0);
}
const files = (await readdir(config.mailDirectory).catch(() => []))
  .filter((name) => name.endsWith('.eml'))
  .sort()
  .slice(-5);
if (!files.length)
  console.log('El buzón está vacío. Solicita recuperar tu contraseña desde la aplicación.');
for (const file of files) {
  const raw = await readFile(path.join(config.mailDirectory, file), 'utf8');
  const decoded = raw
    .replace(/=\r?\n/g, '')
    .replace(/=([A-F\d]{2})/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
  const link = decoded.match(/https?:\/\/[^\s<>"']+\/restablecer-contrasena#[a-f0-9]{64}/)?.[0];
  console.log(
    `\nCorreo local: ${file}\n${link || 'Abre el archivo .eml en tu cliente de correo.'}`,
  );
}
