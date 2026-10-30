import { call, first, paginated } from '../repositories/procedures.js';
import { requireRole } from '../lib/security.js';
import { validate } from '../validators/index.js';
import {
  scheduleSchema,
  schedulesAdminSchema,
  schedulesPublicSchema,
  reservationsAdminSchema,
  holdSchema,
  cancelSchema,
  myReservationsSchema,
  toUtcSql,
} from '../validators/booking.js';

export default {
  name: 'booking',
  dependencies: ['db'],
  actions: {
    adminSchedules: {
      async handler(ctx) {
        const user = requireRole(ctx, ['admin', 'superadmin']);
        const { courseId, search, page, limit } = validate(schedulesAdminSchema, ctx.params);
        return paginated(
          await call(ctx, 'sp_schedules_admin', [user.id, courseId ?? null, search, page, limit]),
          page,
          limit,
        );
      },
    },
    saveSchedule: {
      async handler(ctx) {
        const user = requireRole(ctx, ['admin', 'superadmin']);
        const data = validate(scheduleSchema, ctx.params);
        const result = first(
          await call(ctx, 'sp_schedule_save', [
            user.id,
            data.id,
            data.courseId,
            toUtcSql(data.startsAt),
            toUtcSql(data.endsAt),
            data.capacity,
            data.status,
          ]),
        );
        return { id: result.id, message: 'Horario guardado correctamente.' };
      },
    },
    publicSchedules: {
      async handler(ctx) {
        const { slug, page, limit } = validate(schedulesPublicSchema, ctx.params);
        return paginated(await call(ctx, 'sp_schedules_public', [slug, page, limit]), page, limit);
      },
    },
    hold: {
      async handler(ctx) {
        const user = requireRole(ctx);
        const { scheduleId } = validate(holdSchema, ctx.params);
        const reservation = first(await call(ctx, 'sp_reservation_hold', [user.id, scheduleId]));
        ctx.meta.$statusCode = reservation.reused ? 200 : 201;
        return {
          reservation,
          message: reservation.reused
            ? 'Ya tienes un apartado vigente para este horario.'
            : 'Tu lugar quedó apartado durante 15 minutos.',
        };
      },
    },
    cancel: {
      async handler(ctx) {
        const user = requireRole(ctx);
        const { id } = validate(cancelSchema, ctx.params);
        await call(ctx, 'sp_reservation_cancel', [user.id, id]);
        return { message: 'Cancelaste tu apartado. El lugar está disponible nuevamente.' };
      },
    },
    mine: {
      async handler(ctx) {
        const user = requireRole(ctx);
        const { page, limit } = validate(myReservationsSchema, ctx.params);
        return paginated(
          await call(ctx, 'sp_reservations_mine', [user.id, page, limit]),
          page,
          limit,
        );
      },
    },
    adminReservations: {
      async handler(ctx) {
        const user = requireRole(ctx, ['admin', 'superadmin']);
        const { scheduleId, status, search, page, limit } = validate(
          reservationsAdminSchema,
          ctx.params,
        );
        return paginated(
          await call(ctx, 'sp_reservations_admin', [
            user.id,
            scheduleId ?? null,
            status,
            search,
            page,
            limit,
          ]),
          page,
          limit,
        );
      },
    },
  },
};
