import { z } from 'zod';
import { DateTime } from 'luxon';
import { pageSchema, slugSchema } from './index.js';

export const academyZone = 'America/Mexico_City';
export const positiveId = z
  .union([z.number(), z.string().regex(/^[1-9]\d*$/)])
  .pipe(z.coerce.number().int().positive().max(2147483647));
const localDateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Selecciona una fecha y una hora válidas.')
  .refine((value) => {
    const date = DateTime.fromISO(value, { zone: academyZone });
    return date.isValid && date.year >= 1000 && date.toFormat("yyyy-MM-dd'T'HH:mm") === value;
  }, 'La fecha o la hora no son válidas.');

export const scheduleSchema = z
  .object({
    id: positiveId.nullable().optional().default(null),
    courseId: positiveId,
    startsAt: localDateTime,
    endsAt: localDateTime,
    capacity: positiveId,
    status: z.enum(['active', 'inactive']),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      DateTime.fromISO(data.endsAt, { zone: academyZone }) <=
      DateTime.fromISO(data.startsAt, { zone: academyZone })
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: 'La fecha de fin debe ser posterior al inicio.',
      });
    }
  });
export const schedulesAdminSchema = pageSchema.extend({ courseId: positiveId.optional() });
export const schedulesPublicSchema = pageSchema
  .omit({ search: true })
  .extend({ slug: slugSchema.shape.slug });
export const reservationsAdminSchema = pageSchema.extend({
  scheduleId: positiveId.optional(),
  status: z.enum(['', 'held', 'confirmed', 'cancelled', 'expired']).optional().default(''),
});
export const holdSchema = z.object({ scheduleId: positiveId }).strict();
export const cancelSchema = z.object({ id: positiveId }).strict();
export const myReservationsSchema = pageSchema.omit({ search: true });
export const toUtcSql = (value) =>
  DateTime.fromISO(value, { zone: academyZone }).toUTC().toFormat('yyyy-MM-dd HH:mm:ss');
