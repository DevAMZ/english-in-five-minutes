import nodemailer from 'nodemailer';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { createHash } from 'node:crypto';
import { mailSettings, assertMailReady } from '../lib/mail-settings.js';
import { createResendClient } from '../lib/resend.js';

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
          from: this.mail.from,
          to: email,
          subject: `Recupera tu contraseña · ${config.appName}`,
          text: `Hola, ${firstName}.\n\nRecupera tu contraseña en este enlace:\n${link}\n\nEl enlace vence en 20 minutos y solo puede utilizarse una vez. Si no solicitaste este cambio, puedes ignorar este correo.`,
          html: `<!doctype html><html lang="es"><head><meta charset="UTF-8"><title>Recupera tu contraseña</title></head><body style="font-family:Arial,sans-serif;background:#f5f6f2;padding:24px;color:#193b35"><main style="max-width:560px;margin:auto;background:white;padding:32px;border-radius:16px"><p>${escape(config.appName)}</p><h1>Recupera tu contraseña</h1><p>Hola, ${escape(firstName)}.</p><p>El enlace vence en <strong>20 minutos</strong> y solo puede utilizarse una vez.</p><p style="margin:32px 0"><a href="${escape(link)}" style="background:#143e36;color:white;padding:16px 22px;border-radius:8px;text-decoration:none">Restablecer mi contraseña</a></p><p>Si no solicitaste este cambio, puedes ignorar este correo.</p><p>También puedes copiar este enlace:</p><p style="word-break:break-all">${escape(link)}</p></main></body></html>`,
        };
        assertMailReady(this.mail, { production: config.production });
        if (this.mail.transport === 'resend') {
          try {
            const result = await this.resend.send(message, `password-reset/${digest(token)}`);
            this.logger.info('Resend aceptó el correo de recuperación.', { messageId: result.id });
            return { sent: true, accepted: true, messageId: result.id };
          } catch (error) {
            this.logger.error('No se pudo confirmar el envío con Resend.', {
              type: error.type || 'RESEND_ERROR',
              status: error.status || null,
            });
            throw error;
          }
        } else if (this.mail.transport === 'smtp') {
          await this.transport.sendMail(message);
        } else {
          if (config.production)
            throw new Error('El transporte de archivos solo está disponible en desarrollo.');
          await mkdir(config.mailDirectory, { recursive: true });
          const result = await this.transport.sendMail(message);
          await writeFile(
            path.join(config.mailDirectory, `${Date.now()}-${digest(token).slice(0, 12)}.eml`),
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
    this.mail = mailSettings();
    if (this.mail.transport === 'resend') {
      this.resend = createResendClient(this.mail);
      return;
    }
    this.transport = nodemailer.createTransport(
      this.mail.transport === 'smtp'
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
  stopped() {
    this.transport?.close();
  },
};
const digest = (token) => createHash('sha256').update(token).digest('hex');
