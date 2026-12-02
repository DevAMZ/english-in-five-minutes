import { ServiceBroker } from 'moleculer';
import database from './services/db.service.js';
import mailer from './services/mailer.service.js';
import auth from './services/auth.service.js';
import academy from './services/academy.service.js';
import gateway from './services/gateway.service.js';
import booking from './services/booking.service.js';
import payments from './services/payments.service.js';
import learning from './services/learning.service.js';
import assessments from './services/assessments.service.js';
import documents from './services/documents.service.js';

export function createBroker({ logger = true, http = true } = {}) {
  const broker = new ServiceBroker({
    namespace: 'english-in-five-minutes',
    logger,
    logLevel: 'info',
    transporter: null,
    cacher: null,
    requestTimeout: 30000,
    retryPolicy: { enabled: false },
  });
  for (const schema of [
    database,
    mailer,
    auth,
    academy,
    booking,
    payments,
    learning,
    assessments,
    documents,
    ...(http ? [gateway] : []),
  ])
    broker.createService(schema);
  return broker;
}
