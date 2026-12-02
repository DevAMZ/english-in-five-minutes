import { z } from 'zod';
import { pageSchema } from './index.js';
import { positiveId } from './booking.js';
import {
  assessmentEditorSchema,
  assessmentAnswersSchema,
} from '../../../../shared/assessments.mjs';

export const assessmentCourseSchema = z.object({ courseId: positiveId }).strict();
export const assessmentSummarySchema = pageSchema
  .pick({ page: true, limit: true })
  .extend({ courseId: positiveId })
  .strict();
export const assessmentSaveSchema = assessmentEditorSchema.extend({ courseId: positiveId });
export const assessmentAttemptSchema = z.object({ attemptId: positiveId }).strict();
export const assessmentSubmitSchema = z
  .object({ attemptId: positiveId, answers: assessmentAnswersSchema })
  .strict();
