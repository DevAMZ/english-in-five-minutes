import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { assessmentFixture, questions, answers } from '../support/assessment-fixture.js';
import { first } from '../../src/repositories/procedures.js';
import { createBroker } from '../../src/broker.js';
import { config } from '../../src/config.js';
let f;
before(async () => {
  f = await assessmentFixture();
});
after(async () => {
  await f?.close();
});
const reject = (fn, code) => assert.rejects(fn, (e) => e.sqlMessage === code);
const start = async (course, user = f.student) =>
  first(await f.call('sp_assessment_start', [user, course])).id;
const result = async (id, user = f.student) => f.call('sp_assessment_attempt_get', [user, id]);
const submit = (id, values = answers()) =>
  f.call('sp_assessment_submit', [f.student, id, JSON.stringify(values)]);

test('MySQL exige rol administrativo y valida preguntas, opciones y respuesta correcta, sin alterar la revisión', async () => {
  const c = await f.course();
  await reject(
    () =>
      f.call('sp_assessment_save', [
        f.student,
        c,
        0,
        'Evaluación',
        'published',
        JSON.stringify(questions()),
      ]),
    'FORBIDDEN',
  );
  for (const qs of [
    [],
    [{ ...questions(1)[0], correctIndex: 2 }],
    [{ ...questions(1)[0], correctIndex: 0.5 }],
    [{ ...questions(1)[0], options: ['única'] }],
    [{ ...questions(1)[0], options: [null, 'Otra'] }],
    [{ ...questions(1)[0], explanation: '' }],
    [{ ...questions(1)[0], prompt: null }],
    [{ ...questions(1)[0], injected: 'extra' }],
  ])
    await reject(() => f.save(c, qs), 'VALIDATION');
  assert.equal(first(await f.save(c)).revision, 1);
  await reject(() => f.save(c), 'ASSESSMENT_CHANGED');
  assert.equal(first(await f.call('sp_assessment_admin_get', [f.actor, c])).revision, 1);
});

test('Solo inscripciones pagadas, evaluación publicada y todas las lecciones completadas desbloquean un intento', async () => {
  const c = await f.course();
  await f.save(c);
  await reject(() => start(c), 'LEARNING_ACCESS_REQUIRED');
  await f.enroll(c);
  await reject(() => start(c), 'ASSESSMENT_LOCKED');
  const { mod, lesson } = await f.content(c, false);
  await reject(() => start(c), 'ASSESSMENT_LOCKED');
  await f.call('sp_learning_progress_save', [f.student, lesson, true]);
  // Los borradores no bloquean la finalización de las lecciones publicadas.
  await f.call('sp_learning_lesson_save', [
    f.actor,
    null,
    mod,
    'Lección en borrador',
    2,
    '',
    null,
    'draft',
  ]);
  await f.save(c, questions(), 1, 'draft');
  await reject(() => start(c), 'ASSESSMENT_UNAVAILABLE');
  await f.save(c, questions(), 2);
  assert.ok(await start(c));
});

test('Veinte aperturas simultáneas reutilizan un solo intento y no exponen la solución', async () => {
  const { course } = await f.ready();
  const opened = await Promise.all(
    Array.from({ length: 20 }, () => f.concurrent('sp_assessment_start', [f.student, course])),
  );
  const ids = new Set(opened.map((sets) => first(sets).id));
  assert.equal(ids.size, 1);
  const sets = await result([...ids][0]);
  assert.equal(first(sets).attempt_number, 1);
  assert.equal(sets[1].length, 5);
  assert.ok(sets[1].every((q) => q.correct_index === null && q.explanation === null));
  assert.equal(
    first(await f.call('sp_assessment_summary', [f.student, course, 1, 10])).attempts_used,
    1,
  );
});

test('La calificación es del servidor: cuatro de cinco aprueba; tres de cinco no aprueba', async () => {
  const { course } = await f.ready();
  const id = await start(course);
  await submit(id, answers(5, 4));
  let r = first(await result(id));
  assert.equal(Number(r.score_percent), 80);
  assert.equal(r.passed, 1);
  assert.equal(r.correct_count, 4);
  const second = await start(course);
  await submit(second, answers(5, 3));
  r = first(await result(second));
  assert.equal(Number(r.score_percent), 60);
  assert.equal(r.passed, 0);
  const qs = (await result(second))[1];
  assert.ok(qs.every((q) => q.explanation.includes('presentarte')));
});

test('La evaluación conserva la instantánea aunque se edite o se retire después de iniciar', async () => {
  const { course } = await f.ready();
  const id = await start(course);
  await f.save(
    course,
    questions(2).map((q) => ({ ...q, correctIndex: 1, explanation: 'Nueva explicación.' })),
    1,
    'draft',
  );
  assert.equal(await start(course), id);
  await submit(id);
  const sets = await result(id);
  assert.equal(first(sets).total_questions, 5);
  assert.equal(first(sets).assessment_revision, 1);
  assert.equal(first(sets).passed, 1);
  assert.ok(sets[1][0].explanation.includes('presentarte'));
});

test('Las respuestas faltantes, repetidas, ajenas, fuera de rango y manipuladas no cierran el intento', async () => {
  const { course } = await f.ready();
  const id = await start(course);
  for (const values of [
    [],
    answers(4),
    [...answers(4), answers(1)[0]],
    answers().map((a) => ({ ...a, optionIndex: 5 })),
    answers().map((a) => ({ ...a, questionId: 99 })),
    answers().map((a) => ({ ...a, optionIndex: '0' })),
    answers().map((a) => ({ ...a, passed: true })),
  ])
    await reject(() => submit(id, values), 'ASSESSMENT_ANSWERS');
  assert.equal(first(await result(id)).submitted_at, null);
  await submit(id);
});

test('Veinte entregas simultáneas generan un solo resultado y un solo evento de bitácora', async () => {
  const { course } = await f.ready();
  const id = await start(course);
  await Promise.all(
    Array.from({ length: 20 }, () =>
      f.concurrent('sp_assessment_submit', [f.student, id, JSON.stringify(answers())]),
    ),
  );
  const before = first(await result(id));
  await submit(id, answers(5, 0));
  assert.deepEqual(first(await result(id)), before);
  const [[row]] = await f.admin.execute(
    "SELECT COUNT(*) AS total FROM audit_logs WHERE action='assessment.submitted' AND entity_id=?",
    [id],
  );
  assert.equal(row.total, 1);
});

test('El cuarto intento se rechaza incluso con aperturas simultáneas y después de editar la evaluación', async () => {
  const { course } = await f.ready();
  for (let i = 0; i < 3; i++) {
    const id = await start(course);
    await submit(id);
  }
  await f.save(course, questions(), 1);
  const extra = await Promise.allSettled(
    Array.from({ length: 10 }, () => f.concurrent('sp_assessment_start', [f.student, course])),
  );
  assert.ok(
    extra.every((r) => r.status === 'rejected' && r.reason.sqlMessage === 'ASSESSMENT_LIMIT'),
  );
});

test('La propiedad, la inscripción revocada y una cuenta desactivada protegen lectura y entrega', async () => {
  const { course, enrollment } = await f.ready();
  const id = await start(course);
  await f.enroll(course, f.other);
  await reject(() => result(id, f.other), 'NOT_FOUND');
  await reject(
    () => f.call('sp_assessment_submit', [f.other, id, JSON.stringify(answers())]),
    'NOT_FOUND',
  );
  await f.call('sp_payment_verify', [
    enrollment.order,
    enrollment.provider,
    '10.00',
    'MXN',
    'refunded',
    true,
  ]);
  await reject(() => result(id), 'LEARNING_ACCESS_REQUIRED');
  await reject(() => submit(id), 'LEARNING_ACCESS_REQUIRED');
  const enrolled = await f.ready();
  const active = await start(enrolled.course);
  await f.admin.execute('UPDATE users SET active=FALSE WHERE id=?', [f.student]);
  try {
    await reject(() => result(active), 'UNAUTHORIZED');
  } finally {
    await f.admin.execute('UPDATE users SET active=TRUE WHERE id=?', [f.student]);
  }
});

test('Paginación, UTF-8 e inyección: el usuario EXECUTE conserva datos literales sin acceso directo a tablas', async () => {
  const q = questions(1);
  q[0].prompt = "¿Qué significa? '; DROP TABLE users; -- ✨";
  const { course } = await f.ready(q),
    id = await start(course);
  await submit(id, answers(1));
  assert.equal((await result(id))[1][0].prompt, q[0].prompt);
  const summary = await f.call('sp_assessment_summary', [f.student, course, 1, 1]);
  assert.equal(summary[1].length, 1);
  assert.equal(summary[2][0].total, 1);
  await reject(() => f.call('sp_assessment_summary', [f.student, course, 1, 50000]), 'VALIDATION');
  await assert.rejects(
    () => f.runtime.query('SELECT * FROM assessment_attempts'),
    (e) => e.code === 'ER_TABLEACCESS_DENIED_ERROR',
  );
});

test('HTTP: contrato completo, sin soluciones antes de entregar, sin suplantar actor y sin cambiar la nota por reenvío', async () => {
  const { course } = await f.ready();
  const original = { ...config.db };
  Object.assign(config.db, f.db);
  const broker = createBroker({ logger: false });
  broker.getLocalService('gateway').settings.port = 0;
  try {
    await broker.start();
    const base = `http://127.0.0.1:${broker.getLocalService('gateway').server.address().port}/api`;
    const request = async (path, { method = 'GET', body, cookie, origin = config.origin } = {}) => {
      const r = await fetch(base + path, {
        method,
        headers: {
          Origin: origin,
          'Content-Type': 'application/json',
          ...(cookie ? { Cookie: cookie } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return {
        status: r.status,
        data: await r.json(),
        cookie: r.headers.get('set-cookie')?.split(';')[0],
      };
    };
    const [[u]] = await f.admin.execute('SELECT email FROM users WHERE id=?', [f.student]);
    const login = await request('/auth/login', {
      method: 'POST',
      body: { email: u.email, password: f.password },
    });
    assert.equal(login.status, 200);
    const cookie = login.cookie,
      url = `/learning/courses/${course}/assessment`;
    assert.equal((await request(url)).status, 401);
    assert.equal(
      (await request(`/admin/learning/courses/${course}/assessment`, { cookie })).status,
      403,
    );
    assert.equal((await request(`${url}?limit=50000`, { cookie })).status, 422);
    const begun = await request(`${url}/attempts`, { method: 'POST', body: {}, cookie });
    assert.equal(begun.status, 200);
    assert.ok(
      begun.data.questions.every(
        (q) => !Object.hasOwn(q, 'correctIndex') && !Object.hasOwn(q, 'explanation'),
      ),
    );
    const submitUrl = `/learning/assessment-attempts/${begun.data.attempt.id}/submit`;
    assert.equal(
      (
        await request(submitUrl, {
          method: 'POST',
          cookie,
          body: { answers: answers(), score: 100 },
        })
      ).status,
      422,
    );
    assert.equal(
      (
        await request(submitUrl, {
          method: 'POST',
          cookie,
          body: { answers: answers() },
          origin: 'https://invalid.example',
        })
      ).status,
      403,
    );
    const delivered = await request(submitUrl, {
      method: 'POST',
      cookie,
      body: { answers: answers(5, 4) },
    });
    assert.equal(delivered.status, 200);
    assert.equal(delivered.data.attempt.score_percent, 80);
    assert.equal(delivered.data.attempt.passed, true);
    assert.equal(delivered.data.questions[0].correctIndex, 0);
    const again = await request(submitUrl, {
      method: 'POST',
      cookie,
      body: { answers: answers(5, 0) },
    });
    assert.equal(again.data.attempt.score_percent, 80);
    assert.equal(
      (await request(`${url}/attempts`, { method: 'POST', cookie, body: { userId: f.other } }))
        .status,
      422,
    );
  } finally {
    await broker.stop();
    Object.assign(config.db, original);
  }
});
