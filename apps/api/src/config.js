import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mailSettings, assertMailReady } from './lib/mail-settings.js';
import { loadApiEnvironment } from './lib/environment.js';
import { databaseTls } from './lib/database-tls.js';
import { paymentOptions } from './lib/payment-options.js';

export const projectRoot = fileURLToPath(new URL('../../../', import.meta.url));
const environmentFile = loadApiEnvironment(fileURLToPath(new URL('../', import.meta.url)));

const production = process.env.NODE_ENV === 'production';
export const config = Object.freeze({
  production,
  port: Number(process.env.PORT || 3400),
  host: process.env.HOST || '127.0.0.1',
  appName: process.env.APP_NAME || 'English in Five Minutes',
  origin: process.env.WEB_ORIGIN || 'http://127.0.0.1:5173',
  appUrl: process.env.APP_URL || 'http://127.0.0.1:5173',
  cookieName: production ? '__Host-eifm_session' : 'eifm_session',
  mailDirectory: path.join(projectRoot, '.local', 'mail'),
  googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  netlifyProxySecret: process.env.NETLIFY_PROXY_SECRET || '',
  openpay: {
    merchantId: process.env.OPENPAY_MERCHANT_ID || '',
    publicKey: process.env.OPENPAY_PUBLIC_KEY || '',
    privateKey: process.env.OPENPAY_PRIVATE_KEY || '',
    sandbox: process.env.OPENPAY_SANDBOX === 'true',
    webhookUser: process.env.OPENPAY_WEBHOOK_USER || '',
    webhookPassword: process.env.OPENPAY_WEBHOOK_PASSWORD || '',
    ...paymentOptions(),
  },
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    database: process.env.DB_NAME || 'english_in_five_minutes',
    user: process.env.DB_USER || 'eifm_app',
    password: process.env.DB_PASSWORD || '',
    charset: 'utf8mb4',
    timezone: 'Z',
    dateStrings: true,
    multipleStatements: false,
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
    waitForConnections: true,
    queueLimit: 50,
    connectTimeout: 5000,
    ...databaseTls(process.env, path.dirname(environmentFile)),
  },
});

if (config.netlifyProxySecret && Buffer.byteLength(config.netlifyProxySecret, 'utf8') < 32) {
  throw new Error('NETLIFY_PROXY_SECRET debe contener al menos 32 bytes aleatorios.');
}

if (production && (!process.env.DB_PASSWORD || !config.appUrl.startsWith('https://'))) {
  throw new Error('Configura DB_PASSWORD y APP_URL con HTTPS para producción.');
}
if (production) assertMailReady(mailSettings(), { production: true });
