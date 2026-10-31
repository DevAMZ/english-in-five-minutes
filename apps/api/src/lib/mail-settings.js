import { z } from 'zod';

export function mailSettings(env = process.env) {
  const transport = env.MAIL_TRANSPORT || 'smtp';
  if (!['resend', 'file', 'smtp'].includes(transport))
    throw new Error('MAIL_TRANSPORT debe ser resend, file o smtp.');
  const host = (env.SMTP_HOST || '').trim();
  const user = (env.SMTP_USER || '').trim();
  const gmail = host.toLowerCase() === 'smtp.gmail.com';
  return {
    transport,
    from:
      env.MAIL_FROM ||
      (transport === 'resend'
        ? 'English in Five Minutes <onboarding@resend.dev>'
        : transport === 'smtp'
          ? user && `English in Five Minutes <${user}>`
          : 'English in Five Minutes <hola@english.local>'),
    apiKey: env.RESEND_API_KEY || '',
    smtp: {
      host,
      port: Number(env.SMTP_PORT || 587),
      secure: env.SMTP_SECURE || 'false',
      user,
      // Google muestra la contraseña de aplicación en grupos separados por espacios.
      password: gmail ? (env.SMTP_PASSWORD || '').replace(/\s/g, '') : env.SMTP_PASSWORD || '',
      gmail,
    },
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
  } else if (settings.transport === 'smtp') {
    const smtp = settings.smtp;
    if (!smtp?.host || /[\s/\\@]/.test(smtp.host))
      throw new Error('Configura SMTP_HOST con el nombre del servidor de correo.');
    if (!Number.isInteger(smtp.port) || smtp.port < 1 || smtp.port > 65535)
      throw new Error('SMTP_PORT debe ser un puerto válido entre 1 y 65535.');
    if (!['true', 'false'].includes(smtp.secure))
      throw new Error('SMTP_SECURE debe ser true o false.');
    if (Boolean(smtp.user) !== Boolean(smtp.password) || ((production || smtp.gmail) && !smtp.user))
      throw new Error('Completa SMTP_USER y SMTP_PASSWORD en apps/api/.env.');
    if (smtp.gmail) {
      if (!z.email().safeParse(smtp.user).success)
        throw new Error('SMTP_USER debe contener el correo completo de tu cuenta de Google.');
      if ((address[1] || address[2]).trim().toLowerCase() !== smtp.user.toLowerCase())
        throw new Error('Para Gmail, MAIL_FROM debe usar la misma dirección que SMTP_USER.');
      if (!(
        (smtp.port === 465 && smtp.secure === 'true') ||
        (smtp.port === 587 && smtp.secure === 'false')
      ))
        throw new Error('Para Gmail usa SMTP_PORT=465 con SMTP_SECURE=true, o 587 con false.');
    }
  }
}
