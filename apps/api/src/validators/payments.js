import { z } from 'zod';
import { positiveId } from './booking.js';
import { pageSchema } from './index.js';

export const orderId = z.string().regex(/^eifm_[a-f0-9]{32}$/);
export const checkoutSchema = z.object({ id: positiveId }).strict();
export const paymentSchema = z
  .object({
    reservationId: positiveId,
    tokenId: z.string().regex(/^[a-zA-Z0-9]{10,45}$/),
    deviceSessionId: z.string().regex(/^[a-zA-Z0-9]{32}$/),
  })
  .strict();
export const orderSchema = z.object({ orderId }).strict();
export const myPaymentsSchema = pageSchema.omit({ search: true });
export const adminPaymentsSchema = pageSchema.extend({
  status: z.enum(['', 'processing', 'pending', 'paid', 'failed', 'review']).optional().default(''),
});
export const webhookSchema = z
  .object({
    type: z.string().max(80),
    event_date: z.string().max(60).optional(),
    transaction: z
      .object({ id: z.string().regex(/^[a-zA-Z0-9]{1,45}$/) })
      .passthrough()
      .optional(),
    verification_code: z
      .string()
      .regex(/^[a-zA-Z0-9-]{1,100}$/)
      .optional(),
  })
  .passthrough();
