import { call, first, paginated } from '../repositories/procedures.js';
import { requireRole } from '../lib/security.js';
import { validate } from '../validators/index.js';
import { learningVideoEmbed } from '../lib/learning-video.js';
import {
  learningPageSchema,
  learningCourseSchema,
  learningModuleSchema,
  learningAdminCourseSchema,
  learningAdminModuleSchema,
  learningCourseIdSchema,
  learningLessonIdSchema,
  moduleSaveSchema,
  lessonSaveSchema,
  progressSaveSchema,
} from '../validators/learning.js';

export function learningSummary(row) {
  const total = Number(row.total_lessons),
    completed = Number(row.completed_lessons);
  return {
    ...row,
    total_lessons: total,
    completed_lessons: completed,
    progress_percent: total ? Math.min(100, Math.floor((completed * 100) / total)) : 0,
  };
}
const actor = (ctx, preview) => requireRole(ctx, preview ? ['admin', 'superadmin'] : undefined);

export default {
  name: 'learning',
  dependencies: ['db'],
  actions: {
    mine: {
      async handler(ctx) {
        const user = requireRole(ctx),
          { search, page, limit } = validate(learningPageSchema, ctx.params);
        const result = paginated(
          await call(ctx, 'sp_learning_mine', [user.id, search, page, limit]),
          page,
          limit,
        );
        result.data = result.data.map(learningSummary);
        return result;
      },
    },
    course: {
      handler(ctx) {
        return this.course(ctx, false);
      },
    },
    previewCourse: {
      handler(ctx) {
        return this.course(ctx, true);
      },
    },
    modules: {
      handler(ctx) {
        return this.modules(ctx, false);
      },
    },
    adminModules: {
      handler(ctx) {
        return this.modules(ctx, true);
      },
    },
    lessons: {
      handler(ctx) {
        return this.lessons(ctx, false);
      },
    },
    adminLessons: {
      handler(ctx) {
        return this.lessons(ctx, true);
      },
    },
    lesson: {
      handler(ctx) {
        return this.lesson(ctx, false);
      },
    },
    previewLesson: {
      handler(ctx) {
        return this.lesson(ctx, true);
      },
    },
    saveModule: {
      async handler(ctx) {
        const user = actor(ctx, true),
          data = validate(moduleSaveSchema, ctx.params);
        const saved = first(
          await call(ctx, 'sp_learning_module_save', [
            user.id,
            data.id,
            data.courseId,
            data.title,
            data.position,
            data.status,
          ]),
        );
        return { id: saved.id, message: 'Módulo guardado correctamente.' };
      },
    },
    saveLesson: {
      async handler(ctx) {
        const user = actor(ctx, true),
          data = validate(lessonSaveSchema, ctx.params);
        const saved = first(
          await call(ctx, 'sp_learning_lesson_save', [
            user.id,
            data.id,
            data.moduleId,
            data.title,
            data.position,
            data.content,
            data.videoUrl,
            data.status,
          ]),
        );
        return { id: saved.id, message: 'Lección guardada correctamente.' };
      },
    },
    progress: {
      async handler(ctx) {
        const user = requireRole(ctx),
          { lessonId, completed } = validate(progressSaveSchema, ctx.params);
        const progress = first(
          await call(ctx, 'sp_learning_progress_save', [user.id, lessonId, completed]),
        );
        const course = learningSummary(
          first(await call(ctx, 'sp_learning_summary', [user.id, progress.course_id, false])),
        );
        return {
          progress: { ...progress, completed: Boolean(progress.completed) },
          course,
          message: completed
            ? 'Lección completada. ¡Un paso más! ✨'
            : 'La lección quedó pendiente.',
        };
      },
    },
  },
  methods: {
    async course(ctx, preview) {
      const user = actor(ctx, preview),
        { courseId } = validate(learningCourseIdSchema, ctx.params);
      return {
        course: learningSummary(
          first(await call(ctx, 'sp_learning_summary', [user.id, courseId, preview])),
        ),
        preview,
      };
    },
    async modules(ctx, preview) {
      const user = actor(ctx, preview),
        data = validate(preview ? learningAdminCourseSchema : learningCourseSchema, ctx.params);
      return paginated(
        await call(ctx, 'sp_learning_modules', [
          user.id,
          data.courseId,
          preview,
          data.search,
          data.status || '',
          data.page,
          data.limit,
        ]),
        data.page,
        data.limit,
      );
    },
    async lessons(ctx, preview) {
      const user = actor(ctx, preview),
        data = validate(preview ? learningAdminModuleSchema : learningModuleSchema, ctx.params);
      return paginated(
        await call(ctx, 'sp_learning_lessons', [
          user.id,
          data.moduleId,
          preview,
          data.search,
          data.status || '',
          data.page,
          data.limit,
        ]),
        data.page,
        data.limit,
      );
    },
    async lesson(ctx, preview) {
      const user = actor(ctx, preview),
        { lessonId } = validate(learningLessonIdSchema, ctx.params);
      const lesson = first(await call(ctx, 'sp_learning_lesson_get', [user.id, lessonId, preview]));
      return {
        lesson: {
          ...lesson,
          completed: Boolean(lesson.completed),
          video_embed_url: learningVideoEmbed(lesson.video_url),
        },
        preview,
      };
    },
  },
};
