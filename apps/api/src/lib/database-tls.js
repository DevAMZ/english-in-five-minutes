import { readFileSync } from 'node:fs';
import { X509Certificate } from 'node:crypto';
import path from 'node:path';

export function databaseTls(env = process.env, directory = process.cwd()) {
  const enabled = env.DB_TLS || 'false';
  const caFile = env.DB_TLS_CA_FILE?.trim();
  if (!['true', 'false'].includes(enabled)) {
    throw new Error('DB_TLS debe ser true o false.');
  }
  if (enabled === 'false') {
    if (caFile) throw new Error('Activa DB_TLS para utilizar DB_TLS_CA_FILE.');
    return {};
  }
  const ssl = { rejectUnauthorized: true, verifyIdentity: true, minVersion: 'TLSv1.2' };
  if (caFile) {
    try {
      const ca = readFileSync(path.resolve(directory, caFile), 'utf8');
      const certificates = ca.match(
        /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,
      );
      if (!certificates?.length) throw new Error('Invalid CA');
      for (const certificate of certificates) new X509Certificate(certificate);
      ssl.ca = ca;
    } catch {
      throw new Error(
        'No se pudo cargar una CA válida desde DB_TLS_CA_FILE. Revisa el certificado PEM.',
      );
    }
  }
  return { ssl };
}
