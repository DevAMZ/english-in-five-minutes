import { z } from 'zod';

export function mailSettings(env = process.env) {
  const transport = env.MAIL_TRANSPORT || 'resend';
  if (!['resend', 'file', 'smtp'].includes(transport))
    throw new Error('MAIL_TRANSPORT debe ser resend, file o smtp.');
  return {
    transport,
    from: env.MAIL_FROM || 'English in Five Minutes <onboarding@resend.dev>',
    apiKey: env.RESEND_API_KEY || '',
  };
}

export function assertMailReady(settings, { production = false } = {}) {
  if (settings.transport === 'file' && production)
    throw new Error('El buzón local solo está disponible en desarrollo y pruebas.');
  const address = settings.from.match(/^(?:[^<>\r\n]+<([^<>\r\n]+)>|([^<>\s\r\n]+))$/);
  if (!address || !z.email().safeParse((address[1] || address[2]).trim()).success)
    throw new Error('Configura MAIL_FROM con un remitente válido, sin saltos de línea.');
  if (settings.transport === 'resend') {
    if (!/^re_[A-Za-z0-9_-]+$/.test(settings.apiKey))
      throw new Error('Configura RESEND_API_KEY en apps/api/.env con tu clave de envío de Resend.');
    if (production && (address[1] || address[2]).trim().toLowerCase().endsWith('@resend.dev'))
      throw new Error('Configura MAIL_FROM con tu dominio verificado para producción.');
  }
}
