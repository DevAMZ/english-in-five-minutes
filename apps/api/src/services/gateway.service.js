import ApiGateway from 'moleculer-web';
import { config } from '../config.js';
import { hash, sessionToken } from '../lib/security.js';
import { fail } from '../lib/errors.js';
import { requestIp } from '../lib/proxy-ip.js';

export default {
  name: 'gateway',
  mixins: [ApiGateway],
  dependencies: ['auth', 'academy', 'booking', 'payments', 'learning', 'assessments', 'documents'],
  settings: {
    port: config.port,
    ip: config.host,
    logRequestParams: null,
    logResponseData: null,
    log4XXResponses: false,
    assets: false,
    routes: [
      {
        path: '/api/webhooks',
        mappingPolicy: 'restrict',
        autoAliases: false,
        whitelist: ['payments.webhook'],
        // Openpay puede comprobar conectividad o enviar JSON sin Content-Type.
        // Se mantiene el límite y el análisis estricto de JSON en esta ruta exclusiva.
        bodyParsers: { json: { limit: '64kb', type: () => true }, urlencoded: false },
        aliases: { 'POST openpay': 'payments.webhook', 'GET openpay': 'payments.webhook' },
        onBeforeCall(ctx, route, req, res) {
          res.setHeader('Cache-Control', 'no-store');
          ctx.meta.authorization = req.headers.authorization || '';
          ctx.meta.webhookMethod = req.method;
        },
      },
      {
        path: '/api',
        mappingPolicy: 'restrict',
        autoAliases: false,
        whitelist: [
          'auth.*',
          'academy.*',
          'booking.*',
          'payments.*',
          'learning.*',
          'assessments.*',
          'documents.*',
        ],
        bodyParsers: { json: { limit: '64kb' }, urlencoded: false },
        cors: {
          origin: [config.origin],
          methods: ['GET', 'POST', 'PUT', 'PATCH', 'OPTIONS'],
          allowedHeaders: ['Content-Type'],
          credentials: true,
          maxAge: 600,
        },
        aliases: {
          'GET health': 'academy.health',
          'GET learning/courses/:courseId/certificate': 'documents.course',
          'POST learning/courses/:courseId/certificate': 'documents.issue',
          'GET certificates/:folio': 'documents.get',
          'GET certificates/:folio/pdf': 'documents.certificatePdf',
          'POST certificates/:folio/email': 'documents.certificateMail',
          'GET public/certificates/:folio': 'documents.verify',
          'GET admin/certificates': 'documents.adminList',
          'POST admin/certificates/:folio/revoke': 'documents.revoke',
          'GET payments/:orderId/receipt/pdf': 'documents.receiptPdf',
          'POST payments/:orderId/receipt/email': 'documents.receiptMail',
          'GET admin/learning/courses/:courseId/assessment': 'assessments.adminGet',
          'PUT admin/learning/courses/:courseId/assessment': 'assessments.save',
          'GET learning/courses/:courseId/assessment': 'assessments.summary',
          'POST learning/courses/:courseId/assessment/attempts': 'assessments.start',
          'GET learning/assessment-attempts/:attemptId': 'assessments.get',
          'POST learning/assessment-attempts/:attemptId/submit': 'assessments.submit',
          'GET learning/courses': 'learning.mine',
          'GET learning/courses/:courseId': 'learning.course',
          'GET learning/courses/:courseId/modules': 'learning.modules',
          'GET learning/modules/:moduleId/lessons': 'learning.lessons',
          'GET learning/lessons/:lessonId': 'learning.lesson',
          'PUT learning/lessons/:lessonId/progress': 'learning.progress',
          'GET admin/learning/courses/:courseId': 'learning.previewCourse',
          'GET admin/learning/courses/:courseId/modules': 'learning.adminModules',
          'GET admin/learning/modules/:moduleId/lessons': 'learning.adminLessons',
          'GET admin/learning/lessons/:lessonId': 'learning.previewLesson',
          'POST admin/learning/modules': 'learning.saveModule',
          'POST admin/learning/lessons': 'learning.saveLesson',
          'POST auth/signup': 'auth.signup',
          'POST auth/login': 'auth.login',
          'GET auth/google/config': 'auth.googleConfiguration',
          'GET auth/google/status': 'auth.googleStatus',
          'POST auth/google/challenge': 'auth.googleChallenge',
          'POST auth/google/login': 'auth.googleLogin',
          'POST auth/google/link': 'auth.googleLink',
          'GET auth/me': 'auth.me',
          'POST auth/logout': 'auth.logout',
          'POST auth/forgot-password': 'auth.forgot',
          'POST auth/reset-password': 'auth.reset',
          'PATCH profile': 'academy.profile',
          'GET courses': 'academy.courses',
          'GET courses/:slug': 'academy.course',
          'GET admin/dashboard': 'academy.dashboard',
          'GET admin/users': 'academy.users',
          'PATCH admin/users/:id/access': 'academy.access',
          'GET admin/courses': 'academy.adminCourses',
          'POST admin/courses': 'academy.saveCourse',
          'GET admin/audit': 'academy.audit',
          'GET courses/:slug/schedules': 'booking.publicSchedules',
          'GET admin/schedules': 'booking.adminSchedules',
          'POST admin/schedules': 'booking.saveSchedule',
          'GET admin/reservations': 'booking.adminReservations',
          'GET reservations': 'booking.mine',
          'POST reservations': 'booking.hold',
          'POST reservations/:id/cancel': 'booking.cancel',
          'GET payments/config': 'payments.configuration',
          'GET reservations/:id/checkout': 'payments.checkout',
          'POST payments': 'payments.pay',
          'POST payments/card-options': 'payments.cardOptions',
          'GET payments': 'payments.mine',
          'GET payments/:orderId': 'payments.get',
          'POST payments/:orderId/refresh': 'payments.refresh',
          'GET admin/payments': 'payments.adminList',
          'GET admin/payments/:orderId/schedules': 'payments.resolutionSchedules',
          'POST admin/payments/:orderId/reassign': 'payments.reassign',
          'POST admin/payments/:orderId/refund': 'payments.refund',
          'POST admin/payments/:orderId/external-refund': 'payments.externalRefund',
          'GET admin/payments-webhook-verification': 'payments.webhookVerification',
        },
        async onBeforeCall(ctx, route, req, res) {
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Referrer-Policy', 'no-referrer');
          if (
            !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
            req.headers.origin !== config.origin
          ) {
            throw fail('El origen de la solicitud no está permitido.', 403, 'ORIGIN_NOT_ALLOWED');
          }
          ctx.meta.cookie = req.headers.cookie || '';
          ctx.meta.ip = await requestIp(req, {
            secret: config.netlifyProxySecret,
            origin: config.origin,
          });
          const token = sessionToken(ctx);
          if (/^[a-f0-9]{64}$/.test(token)) {
            const sets = await ctx.call('db.procedure', {
              name: 'sp_auth_session_get',
              params: [hash(token)],
            });
            ctx.meta.user = sets[0]?.[0] || null;
          }
        },
      },
    ],
    onError(req, res, error) {
      const status = Number(error.code || error.status || error.statusCode);
      const code = status >= 400 && status <= 599 ? status : 500;
      res.writeHead(code, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...(error.type === 'GOOGLE_RATE_LIMITED' && Number.isInteger(error.data?.retryAfter)
          ? { 'Retry-After': String(Math.max(1, Math.min(60, error.data.retryAfter))) }
          : {}),
      });
      res.end(
        JSON.stringify({
          message:
            code === 500
              ? 'Ocurrió un error inesperado. Inténtalo de nuevo.'
              : code === 404
                ? 'No se encontró el recurso solicitado.'
                : code === 413
                  ? 'La solicitud supera el tamaño permitido.'
                  : error.type === 'entity.parse.failed'
                    ? 'El formato de la solicitud no es válido.'
                    : error.message || 'No se pudo completar la solicitud.',
          type: error.type || 'REQUEST_ERROR',
          ...(error.data?.fields ? { fields: error.data.fields } : {}),
        }),
      );
    },
  },
};
