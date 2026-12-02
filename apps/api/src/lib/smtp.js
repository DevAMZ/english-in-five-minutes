// No se registran respuestas SMTP: pueden contener direcciones o datos del mensaje.
export class SmtpError extends Error {
  constructor(type, message, definitive = false) {
    super(message);
    this.name = 'SmtpError';
    this.type = type;
    this.definitive = definitive;
  }
}

export function smtpError(error) {
  if (error instanceof SmtpError) return error;
  if (error?.code === 'EAUTH')
    return new SmtpError(
      'SMTP_AUTH',
      'Google o el servidor SMTP rechazó las credenciales. Revisa la cuenta y la contraseña de aplicación.',
      true,
    );
  if (['ETIMEDOUT', 'ECONNECTION', 'ECONNREFUSED', 'EDNS', 'ESOCKET'].includes(error?.code))
    return new SmtpError(
      'SMTP_CONNECTION',
      'No se pudo confirmar la conexión SMTP. Revisa la red, el puerto y los permisos del alojamiento.',
    );
  return new SmtpError(
    'SMTP_REJECTED',
    'No se pudo confirmar la aceptación del correo por el servidor SMTP.',
    Number(error?.responseCode) >= 500 && Number(error?.responseCode) < 600,
  );
}

export function smtpOptions(settings, { production = false } = {}) {
  const smtp = settings.smtp;
  return {
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure === 'true',
    requireTLS: (production || smtp.gmail) && smtp.secure !== 'true',
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000,
    dnsTimeout: 10000,
    logger: false,
    debug: false,
    disableFileAccess: true,
    disableUrlAccess: true,
    ...(smtp.user ? { auth: { user: smtp.user, pass: smtp.password } } : {}),
  };
}

export async function sendSmtpMessage(transport, message) {
  try {
    const result = await transport.sendMail(message);
    if (!result.accepted?.length || result.rejected?.length)
      throw new SmtpError('SMTP_REJECTED', 'El servidor SMTP no aceptó el destinatario.', true);
    // SMTP no ofrece idempotencia: un timeout no debe provocar un reenvío automático.
    return { sent: true, accepted: true };
  } catch (error) {
    throw smtpError(error);
  }
}
