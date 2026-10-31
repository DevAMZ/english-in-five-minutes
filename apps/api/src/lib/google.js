import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import { fail } from './errors.js';

export const googleClientIdPattern = /^\d+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/;
const identitySchema = z.object({
  sub: z.string().regex(/^[A-Za-z0-9_-]{1,255}$/),
  email: z
    .string()
    .max(254)
    .pipe(z.email())
    .transform((value) => value.toLowerCase()),
  email_verified: z.literal(true),
  nonce: z.string().regex(/^[a-f0-9]{64}$/),
  given_name: z.string().max(1000).optional(),
  family_name: z.string().max(1000).optional(),
});

export function createGoogleVerifier(
  clientId,
  client = new OAuth2Client({
    clientId,
    transporterOptions: { timeout: 5000, retry: false, retryConfig: { retry: 0 } },
  }),
) {
  return async (credential) => {
    if (!googleClientIdPattern.test(clientId))
      throw fail('El acceso con Google todavía no está configurado.', 503, 'GOOGLE_NOT_CONFIGURED');
    try {
      const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
      const parsed = identitySchema.safeParse(ticket.getPayload());
      if (!parsed.success) throw new Error('Invalid identity');
      // La librería tolera un desfase de reloj; aquí no aceptamos una credencial ya vencida.
      const payload = ticket.getPayload();
      if (!Number.isFinite(payload.exp) || payload.exp <= Date.now() / 1000)
        throw new Error('Expired identity');
      return parsed.data;
    } catch {
      // Los errores originales de la librería pueden incluir el JWT completo.
      throw fail(
        'No se pudo verificar tu acceso con Google. Vuelve a intentarlo.',
        400,
        'GOOGLE_INVALID_TOKEN',
      );
    }
  };
}
