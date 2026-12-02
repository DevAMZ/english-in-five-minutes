import nodemailer from 'nodemailer';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { createHash } from 'node:crypto';
import { mailSettings, assertMailReady } from '../lib/mail-settings.js';
import { createResendClient } from '../lib/resend.js';
import { smtpOptions, sendSmtpMessage } from '../lib/smtp.js';

const escape = (value) =>
  value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );
export default {
  name: 'mailer',
  actions: {
    documentPdf: {
      visibility: 'protected',
      async handler(ctx) {
        const { email, filename, content, kind, deliveryId } = ctx.params;
        if (
          !['certificate', 'receipt'].includes(kind) ||
          !Number.isInteger(deliveryId) ||
          deliveryId < 1 ||
          !Buffer.isBuffer(content) ||
          content.length > 2 * 1024 * 1024 ||
          content.subarray(0, 5).toString() !== '%PDF-' ||
          !/^[a-z0-9_-]+\.pdf$/.test(filename)
        )
          throw new TypeError('El adjunto del documento no es válido.');
        const label = kind === 'certificate' ? 'constancia de finalización' : 'comprobante de pago';
        const message = {
          from: this.mail.from,
          to: email,
          subject: `Tu ${label} · ${config.appName}`,
          text: `Hola.\n\nAdjuntamos tu ${label} de ${config.appName}.\nPuedes consultar tus documentos desde tu cuenta.\n\n${config.appUrl}/mi-cuenta`,
          html: `<!doctype html><html lang="es"><head><meta charset="UTF-8"><title>Tu documento</title></head><body style="font-family:Arial,sans-serif;color:#123747;background:#f4fbfd;padding:24px"><main style="max-width:560px;margin:auto;background:#fff;padding:32px;border-radius:16px"><p>${escape(config.appName)}</p><h1>Tu ${label}</h1><p>El PDF está adjunto a este correo.</p><p><a href="${escape(config.appUrl)}/mi-cuenta">Visitar mi cuenta</a></p><p>Un pequeño paso, cada día.</p></main></body></html>`,
          attachments: [{ filename, content, contentType: 'application/pdf' }],
        };
        assertMailReady(this.mail, { production: config.production });
        if (this.mail.transport === 'resend')
          return this.resend.send(message, `document/${deliveryId}`);
        if (this.mail.transport === 'smtp') return sendSmtpMessage(this.transport, message);
        if (config.production)
          throw new Error('El buzón de archivos solo está disponible en desarrollo.');
        await mkdir(config.mailDirectory, { recursive: true });
        const result = await this.transport.sendMail(message);
        await writeFile(
          path.join(config.mailDirectory, `${Date.now()}-document-${deliveryId}.eml`),
          result.message,
          { mode: 0o600 },
        );
        return { saved: true };
      },
    },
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
          try {
            const result = await sendSmtpMessage(this.transport, message);
            this.logger.info('El servidor SMTP aceptó el correo de recuperación.');
            return result;
          } catch (error) {
            this.logger.error('No se pudo confirmar el envío del correo por SMTP.', {
              type: error.type,
            });
            throw error;
          }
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
        ? smtpOptions(this.mail, { production: config.production })
        : { streamTransport: true, buffer: true, newline: 'unix' },
    );
  },
  stopped() {
    this.transport?.close();
  },
};
const digest = (token) => createHash('sha256').update(token).digest('hex');
