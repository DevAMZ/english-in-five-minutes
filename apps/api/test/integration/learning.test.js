import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import bcrypt from 'bcrypt';
import { config, projectRoot } from '../../src/config.js';
import { sqlStatements } from '../../src/lib/sql-script.js';
import { executeProcedure, first } from '../../src/repositories/procedures.js';
import { createDatabasePool } from '../../src/repositories/pool.js';
import { createBroker } from '../../src/broker.js';
import { testAccount } from '../support/mysql-account.js';
import { learningSummary } from '../../src/services/learning.service.js';

const suffix = randomBytes(6).toString('hex'),
  database = `eifm_test_${suffix}`,
  username = database;
const runtimeConfig = {
  ...config.db,
  database,
  user: username,
  password: randomBytes(24).toString('hex'),
};
const password = 'Contraseña de pruebas 2026';
let admin,
  runtime,
  pool,
  actor,
  student,
  other,
  administrator,
  passwordHash,
  serial = 0;
const call = (name, params) => executeProcedure(runtime, name, params);
const invoke = (name, params) => executeProcedure(pool, name, params);
const sqlDate = (date) => date.toISOString().slice(0, 19).replace('T', ' ');
const validContent = 'Aprende a presentarte en inglés y practica con confianza. ✨';
async function newUser(label) {
  return first(
    await call('sp_auth_signup', [
      'María',
      'Muñoz',
      `${label}-${++serial}@example.invalid`,
      null,
      passwordHash,
    ]),
  ).id;
}
async function newCourse() {
  return first(
    await call('sp_course_save', [
      actor,
      null,
      `learning-${++serial}`,
      'Inglés para tu siguiente paso ✨',
      'Curso de inglés para practicar.',
      'Aprende inglés con lecciones y ejercicios de práctica.',
      '1299.99',
      'beginner',
      'published',
    ]),
  ).id;
}
async function schedule(course) {
  const start = sqlDate(new Date(Date.now() + 86400000 * 10 + ++serial * 60000));
  const end = sqlDate(new Date(new Date(start.replace(' ', 'T') + 'Z').getTime() + 3600000));
  return first(await call('sp_schedule_save', [actor, null, course, start, end, 10, 'active'])).id;
}
async function enrollment(course, user = student, { state = 'completed', cancel = false } = {}) {
  const slot = await schedule(course),
    reservation = first(await call('sp_reservation_hold', [user, slot])).id;
  const order = `eifm_${randomBytes(16).toString('hex')}`,
    provider = `tr${randomBytes(10).toString('hex')}`;
  await call('sp_payment_begin', [user, reservation, order]);
  if (cancel) await call('sp_reservation_cancel', [user, reservation]);
  await call('sp_payment_apply', [order, provider, '1299.99', 'MXN', state, null, '1111', 'visa']);
  await call('sp_payment_verify', [order, provider, '1299.99', 'MXN', state, false]);
  return { order, provider, reservation, slot, user };
}
async function module(course, status = 'published', position = 1, title = 'Primer módulo ✨') {
  return first(
    await call('sp_learning_module_save', [actor, null, course, title, position, status]),
  ).id;
}
async function lesson(
  mod,
  {
    status = 'published',
    position = 1,
    title = 'Tu presentación en inglés',
    content = validContent,
    video = null,
  } = {},
) {
  return first(
    await call('sp_learning_lesson_save', [
      actor,
      null,
      mod,
      title,
      position,
      content,
      video,
      status,
    ]),
  ).id;
}
const summary = async (course, user = student) =>
  learningSummary(first(await call('sp_learning_summary', [user, course, false])));
const rejects = (operation, type) =>
  assert.rejects(operation, (error) => error.sqlMessage === type);

before(async () => {
  admin = await mysql.createConnection({
    ...config.db,
    database: undefined,
    user: process.env.DB_ADMIN_USER || 'root',
    password: process.env.DB_ADMIN_PASSWORD || '',
  });
  await admin.query(
    `CREATE DATABASE ${mysql.escapeId(database)} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
  );
  await admin.changeUser({ database });
  for (const file of (await readdir(path.join(projectRoot, 'database/migrations')))
    .filter((file) => file.endsWith('.sql'))
    .sort())
    for (const statement of sqlStatements(
      await readFile(path.join(projectRoot, 'database/migrations', file), 'utf8'),
    ))
      await admin.query(statement);
  await admin.query(
    `CREATE USER ${testAccount(username)} IDENTIFIED BY ${mysql.escape(runtimeConfig.password)}`,
  );
  await admin.query(`GRANT EXECUTE ON ${mysql.escapeId(database)}.* TO ${testAccount(username)}`);
  runtime = await mysql.createConnection(runtimeConfig);
  await runtime.execute('CALL sp_connection_configure()');
  pool = createDatabasePool({ ...runtimeConfig, connectionLimit: 10, queueLimit: 100 });
  passwordHash = await bcrypt.hash(password, 12);
  actor = await newUser('admin');
  administrator = await newUser('editor');
  student = await newUser('student');
  other = await newUser('other');
  await admin.execute("UPDATE users SET role='superadmin' WHERE id=?", [actor]);
  await admin.execute("UPDATE users SET role='admin' WHERE id=?", [administrator]);
});
after(async () => {
  await pool?.end();
  await runtime?.end();
  if (admin) {
    await admin.query(`DROP DATABASE IF EXISTS ${mysql.escapeId(database)}`);
    await admin.query(`DROP USER IF EXISTS ${testAccount(username)}`);
    await admin.end();
  }
});

test('Solo una inscripción confirmada y pagada concede acceso; un curso vacío tiene 0 %', async () => {
  const course = await newCourse();
  await rejects(
    () => call('sp_learning_summary', [student, course, false]),
    'LEARNING_ACCESS_REQUIRED',
  );
  const pending = await enrollment(course, student, { state: 'in_progress' });
  await rejects(
    () => call('sp_learning_summary', [student, course, false]),
    'LEARNING_ACCESS_REQUIRED',
  );
  await call('sp_payment_apply', [
    pending.order,
    pending.provider,
    '1299.99',
    'MXN',
    'failed',
    null,
    '1111',
    'visa',
  ]);
  await rejects(
    () => call('sp_learning_summary', [student, course, false]),
    'LEARNING_ACCESS_REQUIRED',
  );
  const review = await enrollment(course, student, { cancel: true });
  assert.equal(first(await call('sp_payment_get', [student, review.order])).status, 'review');
  await rejects(
    () => call('sp_learning_summary', [student, course, false]),
    'LEARNING_ACCESS_REQUIRED',
  );
  await enrollment(course);
  assert.equal((await summary(course)).progress_percent, 0);
  await rejects(
    () => call('sp_learning_summary', [other, course, false]),
    'LEARNING_ACCESS_REQUIRED',
  );
  await rejects(() => call('sp_learning_summary', [null, course, false]), 'UNAUTHORIZED');
});

test('La administración previsualiza borradores; el alumno no puede leerlos ni editar contenido', async () => {
  const course = await newCourse(),
    mod = await module(course, 'draft'),
    item = await lesson(mod, { status: 'draft', content: '' });
  await enrollment(course);
  assert.equal(first(await call('sp_learning_lesson_get', [administrator, item, true])).id, item);
  await rejects(() => call('sp_learning_lesson_get', [student, item, true]), 'FORBIDDEN');
  await rejects(() => call('sp_learning_lesson_get', [student, item, false]), 'NOT_FOUND');
  await rejects(
    () =>
      call('sp_learning_module_save', [student, null, course, 'Módulo inválido', 2, 'published']),
    'FORBIDDEN',
  );
  await rejects(
    () =>
      call('sp_learning_lesson_save', [
        student,
        item,
        mod,
        'Lección inválida',
        1,
        validContent,
        null,
        'published',
      ]),
    'FORBIDDEN',
  );
  await rejects(() => call('sp_learning_progress_save', [student, item, true]), 'NOT_FOUND');
  assert.equal((await summary(course)).total_lessons, 0);
});

test('MySQL valida títulos, contenido, videos, orden único y relaciones de módulos y lecciones', async () => {
  const course = await newCourse(),
    mod = await module(course),
    another = await module(course, 'published', 2);
  await rejects(() => module(course, 'published', 1), 'LEARNING_POSITION_DUPLICATE');
  await rejects(() => module(course, 'published', 3, 'ab'), 'VALIDATION');
  await rejects(() => lesson(mod, { content: 'Corto' }), 'LEARNING_CONTENT_REQUIRED');
  await rejects(() => lesson(mod, { content: 'á'.repeat(10001) }), 'VALIDATION');
  await rejects(() => lesson(mod, { video: 'https://evil.example/video' }), 'VALIDATION');
  const item = await lesson(mod, { video: 'https://www.youtube.com/watch?v=M7lc1UVf-VE' });
  await rejects(() => lesson(mod), 'LEARNING_POSITION_DUPLICATE');
  await rejects(
    () =>
      call('sp_learning_lesson_save', [
        actor,
        item,
        another,
        'Mover lección',
        1,
        validContent,
        null,
        'published',
      ]),
    'LEARNING_PARENT_MISMATCH',
  );
  const foreign = await newCourse();
  await rejects(
    () => call('sp_learning_module_save', [actor, mod, foreign, 'Mover módulo', 1, 'published']),
    'LEARNING_PARENT_MISMATCH',
  );
  assert.equal(
    first(await call('sp_learning_lesson_get', [actor, item, true])).video_url,
    'https://www.youtube.com/watch?v=M7lc1UVf-VE',
  );
});

test('Veinte solicitudes concurrentes guardan una sola finalización y un solo evento de progreso', async () => {
  const course = await newCourse(),
    mod = await module(course),
    item = await lesson(mod);
  await enrollment(course);
  await Promise.all(
    Array.from({ length: 20 }, () => invoke('sp_learning_progress_save', [student, item, true])),
  );
  const [[row]] = await admin.execute(
    'SELECT COUNT(*) AS total FROM learning_progress WHERE user_id=? AND lesson_id=?',
    [student, item],
  );
  assert.equal(row.total, 1);
  const [[events]] = await admin.execute(
    "SELECT COUNT(*) AS total FROM audit_logs WHERE actor_id=? AND entity_id=? AND action='learning.progress_changed'",
    [student, item],
  );
  assert.equal(events.total, 1);
  assert.equal((await summary(course)).progress_percent, 100);
  await rejects(
    () => call('sp_learning_progress_save', [other, item, true]),
    'LEARNING_ACCESS_REQUIRED',
  );
  await call('sp_learning_progress_save', [student, item, false]);
  assert.equal((await summary(course)).progress_percent, 0);
  await rejects(() => call('sp_learning_progress_save', [student, item, 2]), 'VALIDATION');
});

test('Editar conserva el avance; publicar, archivar y republicar recalcula solo las lecciones visibles', async () => {
  const course = await newCourse(),
    mod = await module(course),
    firstLesson = await lesson(mod),
    second = await lesson(mod, { position: 2 });
  await enrollment(course);
  await call('sp_learning_progress_save', [student, firstLesson, true]);
  assert.equal((await summary(course)).progress_percent, 50);
  await call('sp_learning_lesson_save', [
    actor,
    firstLesson,
    mod,
    'Presentación actualizada ✨',
    1,
    validContent + ' Más práctica.',
    null,
    'published',
  ]);
  assert.equal((await summary(course)).progress_percent, 50);
  const third = await lesson(mod, { position: 3 });
  assert.equal((await summary(course)).progress_percent, 33);
  await call('sp_learning_lesson_save', [
    actor,
    second,
    mod,
    'Segunda lección',
    2,
    validContent,
    null,
    'archived',
  ]);
  assert.equal((await summary(course)).progress_percent, 50);
  await call('sp_learning_module_save', [actor, mod, course, 'Primer módulo ✨', 1, 'archived']);
  assert.equal((await summary(course)).progress_percent, 0);
  await rejects(() => call('sp_learning_progress_save', [student, third, true]), 'NOT_FOUND');
  await call('sp_learning_module_save', [actor, mod, course, 'Primer módulo ✨', 1, 'published']);
  assert.equal((await summary(course)).progress_percent, 50);
  assert.equal(
    first(await call('sp_learning_lesson_get', [student, firstLesson, false])).completed,
    1,
  );
});

test('Retirar el curso del catálogo, desactivar el horario y el paso del tiempo no eliminan el acceso pagado', async () => {
  const course = await newCourse(),
    mod = await module(course),
    item = await lesson(mod),
    paid = await enrollment(course);
  await call('sp_learning_progress_save', [student, item, true]);
  await call('sp_course_save', [
    actor,
    course,
    'retirado-' + course,
    'Curso retirado del catálogo',
    'Resumen de un curso adquirido.',
    'El contenido sigue disponible para sus alumnos.',
    '1299.99',
    'beginner',
    'draft',
  ]);
  await admin.execute(
    "UPDATE course_schedules SET status='inactive',starts_at='2020-01-01 10:00:00',ends_at='2020-01-01 11:00:00' WHERE id=?",
    [paid.slot],
  );
  assert.equal((await summary(course)).progress_percent, 100);
});

test('Una devolución revoca solo su inscripción y conserva el progreso si hay otra compra válida', async () => {
  const course = await newCourse(),
    mod = await module(course),
    item = await lesson(mod),
    firstPayment = await enrollment(course);
  await call('sp_learning_progress_save', [student, item, true]);
  await call('sp_payment_verify', [
    firstPayment.order,
    firstPayment.provider,
    '1299.99',
    'MXN',
    'completed',
    true,
  ]);
  await rejects(
    () => call('sp_learning_lesson_get', [student, item, false]),
    'LEARNING_ACCESS_REQUIRED',
  );
  const second = await enrollment(course);
  assert.equal((await summary(course)).progress_percent, 100);
  const mine = (await call('sp_learning_mine', [student, '', 1, 100]))[0].filter(
    (row) => row.id === course,
  );
  assert.equal(mine.length, 1);
  await call('sp_payment_verify', [
    second.order,
    second.provider,
    '1299.99',
    'MXN',
    'completed',
    true,
  ]);
  await rejects(
    () => call('sp_learning_progress_save', [student, item, false]),
    'LEARNING_ACCESS_REQUIRED',
  );
  const [[progress]] = await admin.execute(
    'SELECT completed FROM learning_progress WHERE user_id=? AND lesson_id=?',
    [student, item],
  );
  assert.equal(progress.completed, 1);
});

test('La reasignación confirmada concede acceso al mismo curso y restaura su progreso anterior', async () => {
  const course = await newCourse(),
    mod = await module(course),
    item = await lesson(mod),
    original = await enrollment(course);
  await call('sp_learning_progress_save', [student, item, true]);
  await call('sp_payment_verify', [
    original.order,
    original.provider,
    '1299.99',
    'MXN',
    'completed',
    true,
  ]);
  const reviewed = await enrollment(course, student, { cancel: true });
  const target = await schedule(course);
  await call('sp_payment_reassign', [
    actor,
    reviewed.order,
    target,
    'Cambio de horario aprobado ✨',
  ]);
  assert.equal((await summary(course)).progress_percent, 100);
});

test('Listados paginados, filtros literales, UTF-8 e inyección SQL conservan los datos y no exponen contenido completo', async () => {
  const course = await newCourse(),
    mod = await module(course),
    injection = "Lección'; DROP TABLE learning_progress; --";
  await lesson(mod, {
    title: injection,
    content: '<script>alert("x")</script> Texto literal, acentos y emojis ✨',
  });
  await lesson(mod, { position: 2 });
  await lesson(mod, { position: 3 });
  await enrollment(course);
  const sets = await call('sp_learning_lessons', [student, mod, false, '', '', 1, 2]);
  assert.equal(sets[0].length, 2);
  assert.equal(sets[1][0].total, 3);
  assert.equal(Object.hasOwn(sets[0][0], 'content'), false);
  assert.equal(
    (await call('sp_learning_lessons', [student, mod, false, 'DROP TABLE', '', 1, 20]))[0][0].title,
    injection,
  );
  assert.equal(
    (await call('sp_learning_lessons', [student, mod, false, '%', '', 1, 20]))[0].length,
    0,
  );
  await rejects(
    () => call('sp_learning_lessons', [student, mod, false, '', '', 1, 50000]),
    'VALIDATION',
  );
  await assert.rejects(
    () => runtime.query('SELECT * FROM learning_progress'),
    (error) => error.code === 'ER_TABLEACCESS_DENIED_ERROR',
  );
});

test('HTTP: sesión, acceso por inscripción, edición administrativa, progreso propio y vistas previas completas', async () => {
  const course = await newCourse(),
    broker = createBroker({ logger: false });
  const db = broker.getLocalService('db');
  await db.pool.end();
  db.pool = createDatabasePool(runtimeConfig);
  broker.getLocalService('gateway').settings.port = 0;
  await broker.start();
  const base = `http://127.0.0.1:${broker.getLocalService('gateway').server.address().port}/api`;
  const request = async (url, { method = 'GET', body, cookie, origin = config.origin } = {}) => {
    const response = await fetch(base + url, {
      method,
      headers: {
        Origin: origin,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return {
      status: response.status,
      data: await response.json(),
      cookie: response.headers.get('set-cookie')?.split(';')[0],
    };
  };
  async function login(id) {
    const [[user]] = await admin.execute('SELECT email FROM users WHERE id=?', [id]);
    return (await request('/auth/login', { method: 'POST', body: { email: user.email, password } }))
      .cookie;
  }
  try {
    assert.equal((await request('/learning/courses')).status, 401);
    const userCookie = await login(student),
      otherCookie = await login(other),
      adminCookie = await login(administrator);
    assert.equal(
      (await request(`/learning/courses/${course}`, { cookie: userCookie })).status,
      403,
    );
    const savedModule = await request('/admin/learning/modules', {
      method: 'POST',
      cookie: adminCookie,
      body: { courseId: course, title: 'Módulo HTTP ✨', position: 1, status: 'published' },
    });
    assert.equal(savedModule.status, 200);
    const mod = savedModule.data.id;
    const savedLesson = await request('/admin/learning/lessons', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        moduleId: mod,
        title: 'Lección HTTP ✨',
        position: 1,
        status: 'published',
        content: validContent,
        videoUrl: 'https://youtu.be/M7lc1UVf-VE',
      },
    });
    assert.equal(savedLesson.status, 200);
    const item = savedLesson.data.id;
    assert.equal(
      (await request('/admin/learning/modules', { method: 'POST', cookie: userCookie, body: {} }))
        .status,
      403,
    );
    assert.equal(
      (await request(`/admin/learning/lessons/${item}`, { cookie: userCookie })).status,
      403,
    );
    const preview = await request(`/admin/learning/lessons/${item}`, { cookie: adminCookie });
    assert.equal(preview.status, 200);
    assert.equal(preview.data.preview, true);
    assert.match(
      preview.data.lesson.video_embed_url,
      /^https:\/\/www.youtube-nocookie.com\/embed\//,
    );
    await enrollment(course);
    const opened = await request(`/learning/courses/${course}`, { cookie: userCookie });
    assert.equal(opened.status, 200);
    const modules = await request(`/learning/courses/${course}/modules`, { cookie: userCookie });
    assert.equal(modules.data.total, 1);
    const list = await request(`/learning/modules/${mod}/lessons`, { cookie: userCookie });
    assert.equal(list.data.data[0].id, item);
    const progress = await request(`/learning/lessons/${item}/progress`, {
      method: 'PUT',
      cookie: userCookie,
      body: { completed: true },
    });
    assert.equal(progress.status, 200);
    assert.equal(progress.data.course.progress_percent, 100);
    assert.equal(
      (
        await request(`/learning/lessons/${item}/progress`, {
          method: 'PUT',
          cookie: userCookie,
          body: { completed: true, userId: other },
        })
      ).status,
      422,
    );
    assert.equal(
      (
        await request(`/learning/lessons/${item}/progress`, {
          method: 'PUT',
          cookie: otherCookie,
          body: { completed: true },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await request(`/learning/lessons/${item}/progress`, {
          method: 'PUT',
          cookie: userCookie,
          origin: 'https://invalid.example',
          body: { completed: false },
        })
      ).status,
      403,
    );
    const lessonResponse = await request(`/learning/lessons/${item}`, { cookie: userCookie });
    assert.equal(lessonResponse.data.lesson.completed, true);
    assert.equal(
      (await request('/learning/courses?limit=50000', { cookie: userCookie })).status,
      422,
    );
    await admin.execute('UPDATE users SET active=FALSE WHERE id=?', [student]);
    assert.equal((await request(`/learning/lessons/${item}`, { cookie: userCookie })).status, 401);
    await admin.execute('UPDATE users SET active=TRUE WHERE id=?', [student]);
  } finally {
    await broker.stop();
  }
});
