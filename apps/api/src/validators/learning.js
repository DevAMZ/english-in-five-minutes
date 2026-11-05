import { z } from 'zod';
import { pageSchema } from './index.js';
import { positiveId } from './booking.js';
import { normalizeLearningVideo } from '../lib/learning-video.js';

const title = z
  .string()
  .trim()
  .refine(
    (value) => [...value].length >= 3 && [...value].length <= 120,
    'El título debe tener entre 3 y 120 caracteres.',
  );
export const learningStatus = z.enum(['draft', 'published', 'archived']);
const base = {
  id: positiveId.nullable().default(null),
  title,
  position: positiveId,
  status: learningStatus,
};
export const learningPageSchema = pageSchema.strict();
export const learningCourseSchema = pageSchema.extend({ courseId: positiveId }).strict();
export const learningModuleSchema = pageSchema.extend({ moduleId: positiveId }).strict();
export const learningAdminCourseSchema = learningCourseSchema
  .extend({ status: z.enum(['', 'draft', 'published', 'archived']).default('') })
  .strict();
export const learningAdminModuleSchema = learningModuleSchema
  .extend({ status: z.enum(['', 'draft', 'published', 'archived']).default('') })
  .strict();
export const learningCourseIdSchema = z.object({ courseId: positiveId }).strict();
export const learningLessonIdSchema = z.object({ lessonId: positiveId }).strict();
export const moduleSaveSchema = z.object({ ...base, courseId: positiveId }).strict();
export const lessonSaveSchema = z
  .object({
    ...base,
    moduleId: positiveId,
    content: z
      .string()
      .trim()
      .refine((value) => [...value].length <= 10000, 'El contenido admite hasta 10,000 caracteres.')
      .default(''),
    videoUrl: z
      .string()
      .trim()
      .max(1000)
      .default('')
      .transform((value, context) => {
        try {
          return normalizeLearningVideo(value);
        } catch {
          context.addIssue({
            code: 'custom',
            message: 'Usa un enlace HTTPS válido de YouTube o Vimeo.',
          });
          return z.NEVER;
        }
      }),
  })
  .strict()
  .superRefine((data, context) => {
    if (data.status === 'published' && [...data.content].length < 20 && !data.videoUrl)
      context.addIssue({
        code: 'custom',
        path: ['content'],
        message:
          'Para publicar, escribe al menos 20 caracteres de contenido o añade un video válido.',
      });
  });
export const progressSaveSchema = z
  .object({ lessonId: positiveId, completed: z.boolean() })
  .strict();
