import { z } from 'zod';
import { positiveId } from './booking.js';
import { pageSchema } from './index.js';

export const orderId = z.string().regex(/^eifm_[a-f0-9]{32}$/);
export const checkoutSchema = z.object({ id: positiveId }).strict();
const tokenId = z.string().regex(/^[a-zA-Z0-9]{10,45}$/);
export const cardOptionsSchema = z.object({ reservationId: positiveId, tokenId }).strict();
export const paymentSchema = z
  .object({
    reservationId: positiveId,
    method: z.enum(['card', 'store', 'bank_account', 'alipay']).default('card'),
    tokenId: tokenId.optional(),
    deviceSessionId: z
      .string()
      .regex(/^[a-zA-Z0-9]{32}$/)
      .optional(),
    installments: z
      .union([z.literal(1), z.literal(3), z.literal(6), z.literal(9), z.literal(12), z.literal(18)])
      .default(1),
    points: z.enum(['NONE', 'MIXED', 'ONLY_POINTS']).default('NONE'),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.method === 'card' && (!value.tokenId || !value.deviceSessionId))
      context.addIssue({
        code: 'custom',
        path: ['tokenId'],
        message: 'Valida la tarjeta antes de continuar.',
      });
    if (
      value.method !== 'card' &&
      (value.tokenId ||
        value.deviceSessionId ||
        value.installments !== 1 ||
        value.points !== 'NONE')
    )
      context.addIssue({
        code: 'custom',
        message: 'Este método no admite datos de tarjeta, puntos ni mensualidades.',
      });
  });
export const orderSchema = z.object({ orderId }).strict();
export const myPaymentsSchema = pageSchema.omit({ search: true });
export const adminPaymentsSchema = pageSchema.extend({
  status: z
    .enum(['', 'processing', 'pending', 'paid', 'failed', 'review', 'refunded'])
    .optional()
    .default(''),
});
const resolutionReason = z
  .string()
  .trim()
  .min(1, 'Escribe el motivo de la resolución.')
  .max(250, 'El motivo admite un máximo de 250 caracteres.');
export const reassignSchema = z
  .object({ orderId, scheduleId: positiveId, reason: resolutionReason })
  .strict();
export const refundSchema = z
  .object({
    orderId,
    reason: resolutionReason,
    confirm: z.literal(true, { error: 'Confirma la devolución total en sandbox.' }),
  })
  .strict();
export const externalRefundSchema = z
  .object({
    orderId,
    reason: resolutionReason,
    evidence: z.string().trim().min(3).max(120),
    confirm: z.literal(true),
  })
  .strict();
export const resolutionSchedulesSchema = pageSchema.omit({ search: true }).extend({ orderId });
export const webhookSchema = z
  .object({
    type: z.string().max(80),
    event_date: z.string().max(60).nullable().optional(),
    transaction: z
      .object({ id: z.string().regex(/^[a-zA-Z0-9]{1,45}$/) })
      .passthrough()
      .nullable()
      .optional(),
    verification_code: z
      .string()
      .regex(/^[a-zA-Z0-9-]{1,100}$/)
      .nullable()
      .optional(),
  })
  .passthrough()
  .superRefine((event, context) => {
    if (
      (event.type.startsWith('charge.') || event.type === 'spei.received') &&
      !event.transaction
    ) {
      context.addIssue({
        code: 'custom',
        path: ['transaction'],
        message: 'La notificación de cargo debe incluir su transacción.',
      });
    }
  });
