import { setTimeout as delay } from 'node:timers/promises';
import { assertMailReady } from './mail-settings.js';

export class ResendError extends Error {
  constructor(type, status = null) {
    const messages = {
      RESEND_NOT_CONFIGURED: 'Configura la clave de Resend y el remitente en apps/api/.env.',
      RESEND_AUTH:
        'Resend rechazó la clave de envío. Revisa sus permisos y el remitente verificado.',
      RESEND_QUOTA:
        'Resend alcanzó una cuota de envío. Revisa el límite diario o mensual de tu cuenta.',
      RESEND_RATE_LIMIT: 'Resend está limitando las solicitudes. Inténtalo nuevamente más tarde.',
      RESEND_REJECTED:
        'Resend no aceptó el correo. Revisa el remitente y las restricciones de tu cuenta.',
      RESEND_UNAVAILABLE: 'No se pudo confirmar la aceptación del correo en Resend.',
    };
    super(messages[type] || messages.RESEND_UNAVAILABLE);
    this.type = type;
    this.status = status;
  }
}

export function createResendClient(settings, { fetcher = fetch, wait = delay } = {}) {
  return {
    async send(message, idempotencyKey) {
      try {
        assertMailReady({ ...settings, transport: 'resend' });
      } catch {
        throw new ResendError('RESEND_NOT_CONFIGURED');
      }
      if (!/^[a-zA-Z0-9/_:-]{1,256}$/.test(idempotencyKey || ''))
        throw new TypeError('El envío requiere una referencia de idempotencia válida.');
      const body = JSON.stringify({
        from: settings.from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(message.attachments?.length
          ? {
              attachments: message.attachments.map((attachment) => ({
                filename: attachment.filename,
                content: attachment.content.toString('base64'),
              })),
            }
          : {}),
      });
      for (let attempt = 0; attempt < 3; attempt++) {
        let error,
          retry = false,
          retryAfter = 0;
        try {
          const response = await fetcher('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${settings.apiKey}`,
              'Content-Type': 'application/json',
              'Idempotency-Key': idempotencyKey,
            },
            body,
            signal: AbortSignal.timeout(6000),
            redirect: 'error',
          });
          const data = await response.json().catch(() => null);
          if (response.ok && typeof data?.id === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(data.id))
            return { id: data.id, accepted: true };
          const quota = typeof data?.name === 'string' && /quota/.test(data.name);
          const concurrent =
            response.status === 409 && data?.name === 'concurrent_idempotent_requests';
          error = new ResendError(
            quota
              ? 'RESEND_QUOTA'
              : response.status === 429
                ? 'RESEND_RATE_LIMIT'
                : [401, 403].includes(response.status)
                  ? 'RESEND_AUTH'
                  : response.status >= 400 && response.status < 500
                    ? 'RESEND_REJECTED'
                    : 'RESEND_UNAVAILABLE',
            response.status,
          );
          retryAfter = Number(response.headers?.get('retry-after') || 0);
          retry =
            !quota &&
            (response.status === 429 || response.status >= 500 || response.ok || concurrent);
          // Un límite largo se reporta; no bloquear la recuperación durante minutos u horas.
          if (!Number.isFinite(retryAfter) || retryAfter > 3) retry = false;
        } catch {
          error = new ResendError('RESEND_UNAVAILABLE');
          retry = true;
        }
        if (!retry || attempt === 2) throw error;
        await wait(
          Math.max(1000 * 2 ** attempt, retryAfter * 1000) + Math.floor(Math.random() * 200),
        );
      }
    },
  };
}
