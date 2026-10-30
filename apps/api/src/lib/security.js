import { createHash, randomBytes } from 'node:crypto';
import { parse, serialize } from 'cookie';
import { config } from '../config.js';
import { fail } from './errors.js';

export const hash = (value) => createHash('sha256').update(value).digest('hex');
export const newToken = () => randomBytes(32).toString('hex');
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
