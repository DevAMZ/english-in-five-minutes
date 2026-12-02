import { call, first } from '../repositories/procedures.js';
import { requireRole } from '../lib/security.js';
import { validate } from '../validators/index.js';
import {
  assessmentCourseSchema,
  assessmentSummarySchema,
  assessmentSaveSchema,
  assessmentAttemptSchema,
  assessmentSubmitSchema,
} from '../validators/assessments.js';

const json = (value) => (typeof value === 'string' ? JSON.parse(value) : value);
export function assessmentResult(row) {
  return {
    ...row,
    score_percent: row.score_percent == null ? null : Number(row.score_percent),
    passed: row.passed == null ? null : Boolean(row.passed),
  };
}
export async function readAssessmentAttempt(ctx, userId, attemptId) {
  const sets = await call(ctx, 'sp_assessment_attempt_get', [userId, attemptId]);
  const attempt = assessmentResult(first(sets));
  return {
    attempt,
    questions: sets[1].map((q) => ({
      id: q.question_id,
      prompt: q.prompt,
      options: json(q.options),
      ...(attempt.submitted_at
        ? {
            correctIndex: Number(json(q.correct_index)),
            explanation: q.explanation,
            selectedIndex: Number(q.selected_index),
          }
        : {}),
    })),
  };
}
export default {
  name: 'assessments',
  dependencies: ['db'],
  actions: {
    adminGet: {
      async handler(ctx) {
        const user = requireRole(ctx, ['admin', 'superadmin']);
        const { courseId } = validate(assessmentCourseSchema, ctx.params);
        const assessment = first(await call(ctx, 'sp_assessment_admin_get', [user.id, courseId]));
        return {
          assessment: assessment ? { ...assessment, questions: json(assessment.questions) } : null,
        };
      },
    },
    save: {
      async handler(ctx) {
        const user = requireRole(ctx, ['admin', 'superadmin']);
        const data = validate(assessmentSaveSchema, ctx.params);
        const result = first(
          await call(ctx, 'sp_assessment_save', [
            user.id,
            data.courseId,
            data.revision,
            data.title,
            data.status,
            JSON.stringify(data.questions),
          ]),
        );
        return { ...result, message: 'Evaluación guardada correctamente.' };
      },
    },
    summary: {
      async handler(ctx) {
        const user = requireRole(ctx);
        const { courseId, page, limit } = validate(assessmentSummarySchema, ctx.params);
        const sets = await call(ctx, 'sp_assessment_summary', [user.id, courseId, page, limit]);
        const summary = first(sets);
        return {
          summary: {
            ...summary,
            attempts_used: Number(summary.attempts_used),
            unlocked: Boolean(
              summary.revision &&
              Number(summary.total_lessons) > 0 &&
              Number(summary.completed_lessons) === Number(summary.total_lessons),
            ),
            passing_percent: 80,
            max_attempts: 3,
          },
          data: sets[1].map(assessmentResult),
          total: Number(sets[2][0].total),
          page,
          limit,
        };
      },
    },
    start: {
      async handler(ctx) {
        const user = requireRole(ctx);
        const { courseId } = validate(assessmentCourseSchema, ctx.params);
        const { id } = first(await call(ctx, 'sp_assessment_start', [user.id, courseId]));
        return readAssessmentAttempt(ctx, user.id, id);
      },
    },
    get: {
      async handler(ctx) {
        const user = requireRole(ctx);
        const { attemptId } = validate(assessmentAttemptSchema, ctx.params);
        return readAssessmentAttempt(ctx, user.id, attemptId);
      },
    },
    submit: {
      async handler(ctx) {
        const user = requireRole(ctx);
        const { attemptId, answers } = validate(assessmentSubmitSchema, ctx.params);
        await call(ctx, 'sp_assessment_submit', [user.id, attemptId, JSON.stringify(answers)]);
        return readAssessmentAttempt(ctx, user.id, attemptId);
      },
    },
  },
};
