import { randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { requireRole, hash } from '../lib/security.js';
import { fail } from '../lib/errors.js';
import { call, first, paginated } from '../repositories/procedures.js';
import { validate } from '../validators/index.js';
import {
  certificateCourseSchema,
  certificateSchema,
  receiptSchema,
  revokeSchema,
  certificateMailSchema,
  receiptMailSchema,
  certificatesAdminSchema,
} from '../validators/documents.js';
import { certificatePdf, receiptPdf } from '../lib/document-pdf.js';

const environment = () =>
  !config.production ? 'local' : config.openpay.sandbox ? 'sandbox' : 'production';
const safeCertificate = (row) =>
  row
    ? { ...row, score_snapshot: Number(row.score_snapshot), is_valid: Boolean(row.is_valid) }
    : null;
export const verificationUrl = (folio) => `${config.appUrl}/verificar-constancia/${folio}`;
const mailMessages = {
  accepted: 'El servidor de correo aceptó el mensaje con el PDF. La entrega depende del proveedor.',
  saved: 'El correo con el PDF se guardó en el buzón local de pruebas.',
  pending: 'El envío sigue en proceso. Consulta de nuevo con la misma solicitud.',
  unknown:
    'No se pudo confirmar el envío. Revisa tu buzón antes de solicitar otro; no se reenvió automáticamente.',
  failed: 'No se pudo enviar el documento. Puedes descargar el PDF e intentarlo más tarde.',
};
export default {
  name: 'documents',
  dependencies: ['db', 'mailer'],
  actions: {
    course: {
      async handler(ctx) {
        const user = requireRole(ctx),
          { courseId } = validate(certificateCourseSchema, ctx.params);
        const sets = await call(ctx, 'sp_certificate_course', [user.id, courseId]);
        const progress = sets[1][0];
        return {
          certificate: safeCertificate(first(sets)),
          eligibility: {
            total_lessons: Number(progress.total_lessons),
            completed_lessons: Number(progress.completed_lessons),
            has_passed: Boolean(progress.has_passed),
            can_issue: Boolean(
              progress.total_lessons > 0 &&
              progress.total_lessons === progress.completed_lessons &&
              progress.has_passed,
            ),
          },
        };
      },
    },
    issue: {
      async handler(ctx) {
        const user = requireRole(ctx),
          { courseId } = validate(certificateCourseSchema, ctx.params);
        const certificate = first(
          await call(ctx, 'sp_certificate_issue', [
            user.id,
            courseId,
            randomBytes(32).toString('hex'),
            config.appName,
            environment(),
          ]),
        );
        return {
          certificate: safeCertificate(certificate),
          message: 'Tu constancia está lista. ¡Un logro más! ✨',
        };
      },
    },
    get: {
      async handler(ctx) {
        const user = requireRole(ctx),
          { folio } = validate(certificateSchema, ctx.params);
        const row = first(await call(ctx, 'sp_certificate_get', [user.id, folio]));
        return {
          certificate: safeCertificate(row),
          can_email: row.user_id === user.id,
          verification_url: verificationUrl(folio),
        };
      },
    },
    verify: {
      async handler(ctx) {
        const { folio } = validate(certificateSchema, ctx.params);
        const allowed = first(
          await call(ctx, 'sp_request_limit', [hash(`certificate-verify:${ctx.meta.ip}`), 60, 60]),
        );
        if (!allowed.allowed)
          throw fail(
            'Demasiadas consultas. Inténtalo de nuevo en un minuto.',
            429,
            'VERIFY_RATE_LIMIT',
          );
        const row = first(await call(ctx, 'sp_certificate_verify', [folio]));
        if (!row) throw fail('No se encontró una constancia con ese folio.', 404, 'NOT_FOUND');
        return { certificate: { ...row, is_valid: Boolean(row.is_valid) } };
      },
    },
    adminList: {
      async handler(ctx) {
        const user = requireRole(ctx, ['admin', 'superadmin']);
        const { search, status, page, limit } = validate(certificatesAdminSchema, ctx.params);
        const result = paginated(
          await call(ctx, 'sp_certificates_admin', [user.id, search, status, page, limit]),
          page,
          limit,
        );
        result.data = result.data.map(safeCertificate);
        return result;
      },
    },
    revoke: {
      async handler(ctx) {
        const user = requireRole(ctx, ['admin', 'superadmin']),
          { folio, reason } = validate(revokeSchema, ctx.params);
        await call(ctx, 'sp_certificate_revoke', [user.id, folio, reason]);
        return { message: 'La constancia quedó revocada. Su historial se conserva.' };
      },
    },
    certificatePdf: {
      handler(ctx) {
        return this.download(ctx, 'certificate');
      },
    },
    receiptPdf: {
      handler(ctx) {
        return this.download(ctx, 'receipt');
      },
    },
    certificateMail: {
      handler(ctx) {
        return this.email(ctx, 'certificate');
      },
    },
    receiptMail: {
      handler(ctx) {
        return this.email(ctx, 'receipt');
      },
    },
  },
  methods: {
    async document(ctx, kind, ref) {
      const user = requireRole(ctx);
      if (kind === 'certificate') {
        const row = first(await call(ctx, 'sp_certificate_get', [user.id, ref]));
        if (!row.is_valid)
          throw fail(
            'La constancia no está vigente. Consulta su estado.',
            409,
            'CERTIFICATE_REVOKED',
          );
        return {
          content: await certificatePdf(row, verificationUrl(ref)),
          filename: `constancia-${ref}.pdf`,
        };
      }
      const row = first(await call(ctx, 'sp_receipt_get', [user.id, ref]));
      return { content: await receiptPdf(row, environment()), filename: `comprobante-${ref}.pdf` };
    },
    async download(ctx, kind) {
      const user = requireRole(ctx);
      const data = validate(kind === 'certificate' ? certificateSchema : receiptSchema, ctx.params);
      const allowed = first(
        await call(ctx, 'sp_request_limit', [hash(`document-pdf:${user.id}`), 30, 60]),
      );
      if (!allowed.allowed)
        throw fail('Espera un minuto antes de descargar más documentos.', 429, 'PDF_RATE_LIMIT');
      const pdf = await this.document(ctx, kind, data.folio || data.orderId);
      ctx.meta.$responseType = 'application/pdf';
      ctx.meta.$responseHeaders = {
        'Content-Disposition': `attachment; filename="${pdf.filename}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      };
      return pdf.content;
    },
    async email(ctx, kind) {
      const user = requireRole(ctx);
      const data = validate(
        kind === 'certificate' ? certificateMailSchema : receiptMailSchema,
        ctx.params,
      );
      const ref = data.folio || data.orderId;
      const delivery = first(
        await call(ctx, 'sp_document_mail_begin', [user.id, kind, ref, data.requestId]),
      );
      let status = delivery.status;
      if (delivery.created) {
        let prepared = false;
        try {
          const pdf = await this.document(ctx, kind, ref);
          prepared = true;
          const sent = await ctx.call('mailer.documentPdf', {
            email: delivery.recipient,
            filename: pdf.filename,
            content: pdf.content,
            kind,
            deliveryId: delivery.id,
          });
          status = sent.saved ? 'saved' : 'accepted';
        } catch (error) {
          status =
            !prepared ||
            error.definitive === true ||
            ['SMTP_AUTH', 'RESEND_AUTH', 'RESEND_REJECTED', 'RESEND_NOT_CONFIGURED'].includes(
              error.type,
            )
              ? 'failed'
              : 'unknown';
          this.logger.warn('No se pudo confirmar el correo del documento.', { type: status });
        }
        const finished = first(
          await call(ctx, 'sp_document_mail_finish', [user.id, delivery.id, status]),
        );
        status = finished.status;
      }
      ctx.meta.$statusCode = ['pending', 'unknown'].includes(status) ? 202 : 200;
      return { delivery: { id: delivery.id, status }, message: mailMessages[status] };
    },
  },
};
