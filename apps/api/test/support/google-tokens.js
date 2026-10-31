import { generateKeyPairSync, sign } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { createGoogleVerifier } from '../../src/lib/google.js';

export const testGoogleClientId = '123-test-client.apps.googleusercontent.com';
export function createGoogleTokens(clientId = testGoogleClientId) {
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const client = new OAuth2Client();
  client.getFederatedSignonCertsAsync = async () => ({
    certs: { 'test-key': keys.publicKey.export({ type: 'spki', format: 'pem' }) },
  });
  return {
    verify: createGoogleVerifier(clientId, client),
    issue(claims = {}) {
      const now = Math.floor(Date.now() / 1000);
      const encode = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
      const content = `${encode({ alg: 'RS256', kid: 'test-key' })}.${encode({
        iss: 'https://accounts.google.com',
        aud: clientId,
        iat: now,
        exp: now + 3600,
        sub: '123456789012345678901',
        email: 'google@example.invalid',
        email_verified: true,
        nonce: 'a'.repeat(64),
        given_name: 'María José',
        family_name: 'Pérez',
        ...claims,
      })}`;
      return `${content}.${sign('RSA-SHA256', Buffer.from(content), keys.privateKey).toString('base64url')}`;
    },
  };
}
