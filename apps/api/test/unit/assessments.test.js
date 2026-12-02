import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assessmentSaveSchema,
  assessmentSubmitSchema,
  assessmentCourseSchema,
} from '../../src/validators/assessments.js';
import { readAssessmentAttempt } from '../../src/services/assessments.service.js';
const q = {
  prompt: '¿Cómo te llamas? ✨',
  options: ['My name is Ana.', 'Goodbye.'],
  correctIndex: 0,
  explanation: 'Usamos «My name is» para presentarnos.',
};
const data = {
  courseId: 1,
  revision: 0,
  title: 'Evaluación final ✨',
  status: 'published',
  questions: [q],
};
test('Zod exige una respuesta correcta válida, opciones y explicación; conserva UTF-8', () => {
  assert.equal(assessmentSaveSchema.parse(data).questions[0].prompt, q.prompt);
  for (const patch of [
    { correctIndex: 2 },
    { correctIndex: '0' },
    { correctIndex: true },
    { options: ['única'] },
    { options: ['', 'Otra'] },
    { explanation: '' },
  ])
    assert.equal(
      assessmentSaveSchema.safeParse({ ...data, questions: [{ ...q, ...patch }] }).success,
      false,
    );
});
test('Zod rechaza identificadores manipulados, calificaciones del cliente, duplicados y conjuntos desmedidos', () => {
  for (const courseId of [0, -1, true, 1.1, '1 OR 1=1', 2147483648])
    assert.equal(assessmentCourseSchema.safeParse({ courseId }).success, false);
  assert.equal(
    assessmentSaveSchema.safeParse({ ...data, questions: Array(51).fill(q) }).success,
    false,
  );
  const a = { questionId: 1, optionIndex: 0 };
  for (const body of [
    { answers: [a, a] },
    { answers: [a], score: 100 },
    { answers: [{ ...a, optionIndex: '0' }] },
    { answers: [a], userId: 2 },
  ])
    assert.equal(assessmentSubmitSchema.safeParse({ attemptId: 1, ...body }).success, false);
});
test('La respuesta pública elimina soluciones y explicaciones de un intento abierto', async () => {
  const ctx = {
    call: async () => [
      [{ id: 1, submitted_at: null, passed: null, score_percent: null }],
      [
        {
          question_id: 1,
          prompt: q.prompt,
          options: q.options,
          correct_index: 0,
          explanation: q.explanation,
        },
      ],
    ],
  };
  const response = await readAssessmentAttempt(ctx, 1, 1);
  assert.deepEqual(Object.keys(response.questions[0]), ['id', 'prompt', 'options']);
});
