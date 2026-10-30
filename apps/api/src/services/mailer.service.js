import nodemailer from 'nodemailer';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';

const escape = (value) =>
  value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );
export default {
  name: 'mailer',
  actions: {
    passwordReset: {
      visibility: 'protected',
      async handler(ctx) {
        const { email, firstName, token } = ctx.params;
        const link = `${config.appUrl}/restablecer-contrasena#${token}`;
        const message = {
          from: process.env.MAIL_FROM || 'English in Five Minutes <hola@english.local>',
          to: email,
          subject: `Recupera tu contraseña · ${config.appName}`,
          text: `Hola, ${firstName}.\n\nRecupera tu contraseña en este enlace:\n${link}\n\nEl enlace vence en 20 minutos y solo puede utilizarse una vez. Si no solicitaste este cambio, puedes ignorar este correo.`,
          html: `<!doctype html><html lang="es"><head><meta charset="UTF-8"><title>Recupera tu contraseña</title></head><body style="font-family:Arial,sans-serif;background:#f5f6f2;padding:24px;color:#193b35"><main style="max-width:560px;margin:auto;background:white;padding:32px;border-radius:16px"><p>${escape(config.appName)}</p><h1>Recupera tu contraseña</h1><p>Hola, ${escape(firstName)}.</p><p>El enlace vence en <strong>20 minutos</strong> y solo puede utilizarse una vez.</p><p style="margin:32px 0"><a href="${escape(link)}" style="background:#143e36;color:white;padding:16px 22px;border-radius:8px;text-decoration:none">Restablecer mi contraseña</a></p><p>Si no solicitaste este cambio, puedes ignorar este correo.</p><p>También puedes copiar este enlace:</p><p style="word-break:break-all">${escape(link)}</p></main></body></html>`,
        };
        if (process.env.MAIL_TRANSPORT === 'smtp') {
          await this.transport.sendMail(message);
        } else {
          if (config.production)
            throw new Error('El transporte de archivos solo está disponible en desarrollo.');
          await mkdir(config.mailDirectory, { recursive: true });
          const result = await this.transport.sendMail(message);
          await writeFile(
            path.join(config.mailDirectory, `${Date.now()}-${hashId(token)}.eml`),
            result.message,
            { mode: 0o600 },
          );
          this.logger.info(
            'Correo guardado en el buzón local. Ejecuta npm run mail:inbox para revisarlo.',
          );
        }
        return { sent: true };
      },
    },
  },
  created() {
    this.transport = nodemailer.createTransport(
      process.env.MAIL_TRANSPORT === 'smtp'
        ? {
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT || 587),
            secure: process.env.SMTP_SECURE === 'true',
            requireTLS: config.production && process.env.SMTP_SECURE !== 'true',
            connectionTimeout: 10000,
            socketTimeout: 10000,
            ...(process.env.SMTP_USER
              ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } }
              : {}),
          }
        : { streamTransport: true, buffer: true, newline: 'unix' },
    );
  },
};
const hashId = (token) => token.slice(0, 8);
