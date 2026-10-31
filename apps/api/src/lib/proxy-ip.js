import { isIP } from 'node:net';
import { jwtVerify } from 'jose';
import { fail } from './errors.js';

export async function requestIp(req, { secret = '', origin } = {}) {
  const signature = req.headers['x-nf-sign'];
  // Sin configuración de proxy, ninguna cabecera del cliente sustituye a la IP del socket.
  if (!secret || !signature) return req.socket.remoteAddress || 'unknown';
  try {
    if (typeof signature !== 'string') throw new Error('Invalid signature');
    const { payload } = await jwtVerify(signature, Buffer.from(secret), {
      algorithms: ['HS256'],
      issuer: 'netlify',
      requiredClaims: ['exp', 'site_url', 'deploy_context'],
      clockTolerance: 5,
    });
    if (payload.site_url !== origin || payload.deploy_context !== 'production') {
      throw new Error('Unexpected site');
    }
    const ip = req.headers['x-nf-client-connection-ip'];
    if (typeof ip !== 'string' || !isIP(ip)) throw new Error('Invalid IP');
    return ip.startsWith('::ffff:') && isIP(ip.slice(7)) === 4 ? ip.slice(7) : ip;
  } catch {
    throw fail('No se pudo verificar el proxy de la solicitud.', 403, 'PROXY_SIGNATURE_INVALID');
  }
}
