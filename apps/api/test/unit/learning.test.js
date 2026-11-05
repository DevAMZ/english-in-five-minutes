import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../../src/validators/index.js';
import { normalizeLearningVideo, learningVideoEmbed } from '../../src/lib/learning-video.js';
import {
  moduleSaveSchema,
  lessonSaveSchema,
  progressSaveSchema,
  learningCourseSchema,
} from '../../src/validators/learning.js';
import learning, { learningSummary } from '../../src/services/learning.service.js';

const lesson = {
  id: null,
  moduleId: 1,
  title: 'Tu presentación en inglés ✨',
  position: 1,
  content: 'Practica tu presentación y comparte lo que te gusta hacer.',
  videoUrl: '',
  status: 'published',
};

test('Las lecciones conservan acentos y emojis y aplican los límites y las reglas de publicación', () => {
  assert.equal(validate(lessonSaveSchema, lesson).title, lesson.title);
  assert.equal(
    validate(lessonSaveSchema, { ...lesson, content: 'á'.repeat(10000) }).content.length,
    10000,
  );
  for (const fields of [
    { title: 'ab' },
    { title: ' ' },
    { title: 'a'.repeat(121) },
    { position: 0 },
    { position: 1.5 },
    { position: true },
    { content: 'á'.repeat(10001) },
    { content: 'Muy corto' },
    { status: 'deleted' },
  ])
    assert.throws(() => validate(lessonSaveSchema, { ...lesson, ...fields }));
  assert.doesNotThrow(() =>
    validate(lessonSaveSchema, { ...lesson, content: '', status: 'draft' }),
  );
  assert.doesNotThrow(() =>
    validate(lessonSaveSchema, {
      ...lesson,
      content: '',
      videoUrl: 'https://youtu.be/M7lc1UVf-VE',
    }),
  );
  assert.equal(
    validate(moduleSaveSchema, {
      courseId: 1,
      title: 'Primer módulo',
      position: 1,
      status: 'draft',
    }).id,
    null,
  );
});

test('Solo se aceptan enlaces HTTPS de videos permitidos y se construyen reproductores seguros', () => {
  assert.equal(
    normalizeLearningVideo('https://youtu.be/M7lc1UVf-VE?t=30'),
    'https://www.youtube.com/watch?v=M7lc1UVf-VE',
  );
  assert.equal(
    normalizeLearningVideo('https://www.youtube.com/shorts/M7lc1UVf-VE'),
    'https://www.youtube.com/watch?v=M7lc1UVf-VE',
  );
  assert.equal(
    normalizeLearningVideo('https://www.vimeo.com/123456789/'),
    'https://vimeo.com/123456789',
  );
  assert.equal(
    learningVideoEmbed('https://vimeo.com/123456789'),
    'https://player.vimeo.com/video/123456789',
  );
  assert.equal(
    learningVideoEmbed('https://www.youtube.com/watch?v=M7lc1UVf-VE'),
    'https://www.youtube-nocookie.com/embed/M7lc1UVf-VE',
  );
  for (const url of [
    'javascript:alert(1)',
    'http://youtu.be/M7lc1UVf-VE',
    'https://youtube.com.evil.test/watch?v=M7lc1UVf-VE',
    'https://user:pass@www.youtube.com/watch?v=M7lc1UVf-VE',
    'https://127.0.0.1/video',
    'https://www.youtube.com:444/watch?v=M7lc1UVf-VE',
    'https://youtu.be/../../secret',
    'https://vimeo.com/not-a-video',
  ]) {
    assert.throws(() => validate(lessonSaveSchema, { ...lesson, videoUrl: url }));
    assert.equal(learningVideoEmbed(url), null);
  }
});

test('El progreso exige booleanos e identificadores válidos y no admite suplantar usuarios ni porcentajes', () => {
  assert.deepEqual(validate(progressSaveSchema, { lessonId: '12', completed: false }), {
    lessonId: 12,
    completed: false,
  });
  for (const completed of ['false', 'true', 0, 1, null])
    assert.throws(() => validate(progressSaveSchema, { lessonId: 1, completed }));
  for (const lessonId of [0, -1, 1.1, true, '1 OR 1=1', 2147483648])
    assert.throws(() => validate(progressSaveSchema, { lessonId, completed: true }));
  for (const extra of [{ userId: 1 }, { preview: true }, { progress_percent: 100 }])
    assert.throws(() => validate(progressSaveSchema, { lessonId: 1, completed: true, ...extra }));
  assert.throws(() => validate(learningCourseSchema, { courseId: 1, limit: 50000 }));
});

test('El porcentaje se calcula en el servidor con los contadores de lecciones visibles', () => {
  for (const [total, completed, expected] of [
    [0, 0, 0],
    [3, 1, 33],
    [3, 2, 66],
    [3, 3, 100],
  ])
    assert.equal(
      learningSummary({
        title: 'Inglés',
        total_lessons: String(total),
        completed_lessons: String(completed),
      }).progress_percent,
      expected,
    );
});

test('La acción de progreso usa la identidad de la sesión y procedimientos parametrizados', async () => {
  const calls = [];
  const ctx = {
    meta: { user: { id: 7, role: 'student' } },
    params: { lessonId: 15, completed: true },
    call: async (action, request) => {
      calls.push({ action, ...request });
      return request.name === 'sp_learning_progress_save'
        ? [[{ lesson_id: 15, completed: 1, course_id: 3 }]]
        : [[{ id: 3, title: 'Inglés', total_lessons: 3, completed_lessons: 1 }]];
    },
  };
  const result = await learning.actions.progress.handler(ctx);
  assert.equal(result.course.progress_percent, 33);
  assert.equal(result.progress.completed, true);
  assert.deepEqual(calls[0], {
    action: 'db.procedure',
    name: 'sp_learning_progress_save',
    params: [7, 15, true],
  });
  assert.deepEqual(calls[1].params, [7, 3, false]);
  await assert.rejects(
    () => learning.actions.progress.handler({ ...ctx, params: { ...ctx.params, userId: 99 } }),
    (error) => error.code === 422,
  );
  assert.equal(calls.length, 2);
});

test('Las vistas previas y la edición requieren permisos administrativos antes de consultar MySQL', async () => {
  for (const handler of [
    learning.actions.saveModule.handler,
    learning.actions.saveLesson.handler,
  ]) {
    await assert.rejects(
      () => handler({ meta: { user: { id: 1, role: 'student' } }, params: {} }),
      (error) => error.code === 403,
    );
    await assert.rejects(
      () => handler({ meta: {}, params: {} }),
      (error) => error.code === 401,
    );
  }
});
