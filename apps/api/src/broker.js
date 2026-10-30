import { ServiceBroker } from 'moleculer';
import database from './services/db.service.js';
import mailer from './services/mailer.service.js';
import auth from './services/auth.service.js';
import academy from './services/academy.service.js';
import gateway from './services/gateway.service.js';

export function createBroker({ logger = true, http = true } = {}) {
  const broker = new ServiceBroker({
    namespace: 'english-in-five-minutes',
    logger,
    logLevel: 'info',
    transporter: null,
    cacher: null,
    requestTimeout: 15000,
    retryPolicy: { enabled: false },
  });
  for (const schema of [database, mailer, auth, academy, ...(http ? [gateway] : [])])
    broker.createService(schema);
  return broker;
}
