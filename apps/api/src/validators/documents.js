import { z } from 'zod';
import { pageSchema } from './index.js';
import { positiveId } from './booking.js';
import { orderId } from './payments.js';
export const folio = z.string().regex(/^[a-f0-9]{64}$/, 'El folio no es válido.');
export const certificateCourseSchema = z.object({ courseId: positiveId }).strict();
export const certificateSchema = z.object({ folio }).strict();
export const receiptSchema = z.object({ orderId }).strict();
export const revokeSchema = certificateSchema.extend({ reason: z.string().trim().min(3).max(500) });
const requestId = z
  .string()
  .regex(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
export const certificateMailSchema = certificateSchema.extend({ requestId });
export const receiptMailSchema = receiptSchema.extend({ requestId });
export const certificatesAdminSchema = pageSchema
  .extend({ status: z.enum(['', 'active', 'revoked']).default('') })
  .strict();
