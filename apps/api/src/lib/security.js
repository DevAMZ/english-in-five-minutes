import { createHash, randomBytes } from 'node:crypto';
import { parse, serialize } from 'cookie';
import { config } from '../config.js';
import { fail } from './errors.js';

export const hash = (value) => createHash('sha256').update(value).digest('hex');
export const newToken = () => randomBytes(32).toString('hex');
const googleCookieName = () => (config.production ? '__Host-eifm_google' : 'eifm_google');
// Permite recuperar el mismo nonce desde la cookie HttpOnly aleatoria, sin
// persistirlo en claro ni renovar la vigencia del desafío al recargar la página.
export const googleLoginNonce = (browser) => hash(`google-login:${browser}`);
export function googleBrowserToken(ctx) {
  const token = parse(ctx.meta.cookie || '')[googleCookieName()] || '';
  if (!/^[a-f0-9]{64}$/.test(token))
    throw fail(
      'Inicia nuevamente el acceso con Google desde este navegador.',
      400,
      'GOOGLE_CHALLENGE_INVALID',
    );
  return token;
}
export function setGoogleBrowserCookie(ctx, token = '', clear = false) {
  const previous = ctx.meta.$responseHeaders?.['Set-Cookie'];
  const cookie = serialize(googleCookieName(), token, {
    httpOnly: true,
    secure: config.production,
    sameSite: config.production ? 'none' : 'lax',
    path: '/',
    maxAge: clear ? 0 : 300,
  });
  ctx.meta.$responseHeaders = {
    ...ctx.meta.$responseHeaders,
    'Set-Cookie': previous
      ? [...(Array.isArray(previous) ? previous : [previous]), cookie]
      : cookie,
  };
}
export function sessionToken(ctx) {
  return parse(ctx.meta.cookie || '')[config.cookieName] || '';
}
export function setSessionCookie(ctx, token, clear = false) {
  ctx.meta.$responseHeaders = {
    ...ctx.meta.$responseHeaders,
    'Set-Cookie': serialize(config.cookieName, token, {
      httpOnly: true,
      secure: config.production,
      sameSite: config.production ? 'none' : 'lax',
      path: '/',
      maxAge: clear ? 0 : 8 * 60 * 60,
    }),
  };
}
export function requireRole(ctx, roles) {
  if (!ctx.meta.user) throw fail('Inicia sesión para continuar.', 401, 'UNAUTHORIZED');
  if (roles && !roles.includes(ctx.meta.user.role))
    throw fail('No tienes permiso para realizar esta acción.', 403, 'FORBIDDEN');
  return ctx.meta.user;
}
