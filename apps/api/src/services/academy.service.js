import { call, first, paginated } from '../repositories/procedures.js';
import { requireRole } from '../lib/security.js';
import {
  validate,
  pageSchema,
  profileSchema,
  accessSchema,
  slugSchema,
  courseSchema,
} from '../validators/index.js';
import { fail } from '../lib/errors.js';

export default {
  name: 'academy',
  dependencies: ['db'],
  actions: {
    health: {
      async handler(ctx) {
        await call(ctx, 'sp_health');
        return { status: 'ok', database: 'connected' };
      },
    },
    courses: {
      async handler(ctx) {
        const { search, page, limit } = validate(pageSchema, ctx.params);
        return paginated(
          await call(ctx, 'sp_courses_list', [true, null, search, page, limit]),
          page,
          limit,
        );
      },
    },
    course: {
      async handler(ctx) {
        const { slug } = validate(slugSchema, ctx.params);
        const course = first(await call(ctx, 'sp_course_get', [slug]));
        if (!course) throw fail('Este curso no está disponible.', 404, 'NOT_FOUND');
        return { course };
      },
    },
    profile: {
      async handler(ctx) {
        const user = requireRole(ctx);
        const data = validate(profileSchema, ctx.params);
        return {
          user: first(
            await call(ctx, 'sp_user_profile', [
              user.id,
              data.firstName,
              data.lastName,
              data.phone || null,
            ]),
          ),
        };
      },
    },
    users: {
      async handler(ctx) {
        const user = requireRole(ctx, ['superadmin']);
        const { search, page, limit } = validate(pageSchema, ctx.params);
        return paginated(
          await call(ctx, 'sp_users_list', [user.id, search, page, limit]),
          page,
          limit,
        );
      },
    },
    access: {
      async handler(ctx) {
        const user = requireRole(ctx, ['superadmin']);
        const data = validate(accessSchema, ctx.params);
        await call(ctx, 'sp_user_access', [user.id, data.id, data.role, data.active]);
        return {
          message:
            'Acceso actualizado. Las sesiones de esta cuenta se cerraron para aplicar el cambio.',
        };
      },
    },
    adminCourses: {
      async handler(ctx) {
        const user = requireRole(ctx, ['superadmin', 'admin']);
        const { search, page, limit } = validate(pageSchema, ctx.params);
        return paginated(
          await call(ctx, 'sp_courses_list', [false, user.id, search, page, limit]),
          page,
          limit,
        );
      },
    },
    saveCourse: {
      async handler(ctx) {
        const user = requireRole(ctx, ['superadmin', 'admin']);
        const data = validate(courseSchema, ctx.params);
        const saved = first(
          await call(ctx, 'sp_course_save', [
            user.id,
            data.id,
            data.slug,
            data.title,
            data.summary,
            data.description,
            data.price,
            data.level,
            data.status,
          ]),
        );
        return { id: saved.id, message: 'Curso guardado correctamente.' };
      },
    },
    dashboard: {
      async handler(ctx) {
        const user = requireRole(ctx, ['superadmin', 'admin']);
        return first(await call(ctx, 'sp_dashboard', [user.id]));
      },
    },
    audit: {
      async handler(ctx) {
        const user = requireRole(ctx, ['superadmin']);
        const { page, limit } = validate(pageSchema, ctx.params);
        return paginated(await call(ctx, 'sp_audit_list', [user.id, page, limit]), page, limit);
      },
    },
  },
};
