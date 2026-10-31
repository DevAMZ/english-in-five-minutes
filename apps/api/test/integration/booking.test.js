import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import bcrypt from 'bcrypt';
import { DateTime } from 'luxon';
import { config, projectRoot } from '../../src/config.js';
import { sqlStatements } from '../../src/lib/sql-script.js';
import { executeProcedure, first } from '../../src/repositories/procedures.js';
import { createDatabasePool } from '../../src/repositories/pool.js';
import { createBroker } from '../../src/broker.js';
import { testAccount } from '../support/mysql-account.js';

const suffix = randomBytes(6).toString('hex');
const database = `eifm_test_${suffix}`,
  username = `eifm_test_${suffix}`;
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
  course,
  student,
  second,
  userHash,
  serial = 0;
const sqlDate = (date) => date.toUTC().toFormat('yyyy-MM-dd HH:mm:ss');
const future = (days) => DateTime.utc().plus({ days }).startOf('minute');
const call = (name, params) => executeProcedure(runtime, name, params);
async function newStudent(label) {
  return first(
    await call('sp_auth_signup', [
      'María',
      'Muñoz',
      `${label}-${++serial}@example.invalid`,
      null,
      userHash,
    ]),
  ).id;
}
async function newSchedule(capacity = 1, status = 'active', courseId = course) {
  const start = future(10).plus({ minutes: ++serial });
  const end = start.plus({ hours: 1 });
  const id = first(
    await call('sp_schedule_save', [
      actor,
      null,
      courseId,
      sqlDate(start),
      sqlDate(end),
      capacity,
      status,
    ]),
  ).id;
  return { id, start: sqlDate(start), end: sqlDate(end), capacity, course: courseId };
}
const save = (schedule, changes = {}) => {
  const data = { ...schedule, status: 'active', ...changes };
  return call('sp_schedule_save', [
    actor,
    data.id,
    data.course,
    data.start,
    data.end,
    data.capacity,
    data.status,
  ]);
};
const availability = async (id) =>
  (await call('sp_schedules_admin', [actor, null, '', 1, 100]))[0].find((row) => row.id === id);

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
    .sort()) {
    for (const statement of sqlStatements(
      await readFile(path.join(projectRoot, 'database/migrations', file), 'utf8'),
    ))
      await admin.query(statement);
  }
  await admin.query(
    `CREATE USER ${testAccount(username)} IDENTIFIED BY ${mysql.escape(runtimeConfig.password)}`,
  );
  await admin.query(`GRANT EXECUTE ON ${mysql.escapeId(database)}.* TO ${testAccount(username)}`);
  runtime = await mysql.createConnection(runtimeConfig);
  await runtime.execute('CALL sp_connection_configure()');
  pool = createDatabasePool({ ...runtimeConfig, connectionLimit: 10, queueLimit: 100 });
  userHash = await bcrypt.hash(password, 12);
  actor = first(
    await call('sp_auth_signup', [
      'Administrador',
      'Pruebas',
      'admin-booking@example.invalid',
      null,
      userHash,
    ]),
  ).id;
  await admin.execute("UPDATE users SET role = 'superadmin' WHERE id = ?", [actor]);
  student = await newStudent('alumna');
  second = await newStudent('segunda');
  course = first(
    await call('sp_course_save', [
      actor,
      null,
      'course-booking',
      'Inglés para entrevistas ✨',
      'Tu próximo paso.',
      'Práctica y conversación con José.',
      '1299.99',
      'intermediate',
      'published',
    ]),
  ).id;
});
after(async () => {
  await pool?.end();
  await runtime?.end();
  if (admin) {
    if (!/^eifm_test_[a-f0-9]{12}$/.test(database) || !/^eifm_test_[a-f0-9]{12}$/.test(username))
      throw new Error('Recurso temporal inesperado.');
    await admin.query(`DROP DATABASE IF EXISTS ${mysql.escapeId(database)}`);
    await admin.query(`DROP USER IF EXISTS ${testAccount(username)}`);
    await admin.end();
  }
});

test('MySQL rechaza fechas pasadas, fin inválido, cupos no positivos, duplicados y actores sin permiso', async () => {
  const schedule = await newSchedule(2);
  await assert.rejects(
    () =>
      call('sp_schedule_save', [actor, null, course, schedule.start, schedule.end, 2, 'active']),
    (error) => error.sqlMessage === 'SCHEDULE_DUPLICATE',
  );
  await assert.rejects(
    () =>
      call('sp_schedule_save', [student, null, course, schedule.start, schedule.end, 2, 'active']),
    (error) => error.sqlMessage === 'FORBIDDEN',
  );
  await assert.rejects(
    () =>
      call('sp_schedule_save', [
        actor,
        null,
        course,
        sqlDate(future(-1)),
        sqlDate(future(-1).plus({ hours: 1 })),
        2,
        'active',
      ]),
    (error) => error.sqlMessage === 'SCHEDULE_PAST',
  );
  for (const capacity of [0, -1])
    await assert.rejects(
      () =>
        call('sp_schedule_save', [
          actor,
          null,
          course,
          schedule.start,
          schedule.end,
          capacity,
          'active',
        ]),
      (error) => error.sqlMessage === 'VALIDATION',
    );
  await assert.rejects(
    () => save(schedule, { end: schedule.start }),
    (error) => error.sqlMessage === 'VALIDATION',
  );
});

test('El catálogo pagina horarios y oculta los inactivos y los cursos no publicados', async () => {
  const hidden = await newSchedule(2, 'inactive');
  const draft = first(
    await call('sp_course_save', [
      actor,
      null,
      'draft-booking',
      'Curso borrador',
      '',
      '',
      null,
      'beginner',
      'draft',
    ]),
  ).id;
  const draftSchedule = await newSchedule(2, 'active', draft);
  const listed = await call('sp_schedules_public', ['course-booking', 1, 1]);
  assert.equal(listed[0].length, 1);
  assert.ok(Number(listed[1][0].total) >= 1);
  assert.equal((await call('sp_schedules_public', ['draft-booking', 1, 20]))[0].length, 0);
  await assert.rejects(
    () => call('sp_reservation_hold', [student, hidden.id]),
    (error) => error.sqlMessage === 'SCHEDULE_INACTIVE',
  );
  await assert.rejects(
    () => call('sp_reservation_hold', [student, draftSchedule.id]),
    (error) => error.sqlMessage === 'COURSE_UNAVAILABLE',
  );
  await assert.rejects(
    () => call('sp_schedules_public', ['course-booking', 1, 50000]),
    (error) => error.sqlMessage === 'VALIDATION',
  );
});

test('Veinte reservas simultáneas no sobrepasan un cupo de tres lugares', async () => {
  const schedule = await newSchedule(3);
  const students = [];
  for (let i = 0; i < 20; i++) students.push(await newStudent(`concurrente-${i}`));
  const results = await Promise.allSettled(
    students.map((id) => executeProcedure(pool, 'sp_reservation_hold', [id, schedule.id])),
  );
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 3);
  const rejected = results.filter((result) => result.status === 'rejected');
  assert.equal(rejected.length, 17);
  for (const result of rejected) assert.equal(result.reason.sqlMessage, 'NO_SEATS');
  const actual = await availability(schedule.id);
  assert.equal(Number(actual.occupied), 3);
  assert.equal(Number(actual.available), 0);
});

test('Las repeticiones simultáneas del mismo alumno reutilizan el apartado sin extender su vigencia', async () => {
  const schedule = await newSchedule(1);
  const results = await Promise.all(
    Array.from({ length: 12 }, () =>
      executeProcedure(pool, 'sp_reservation_hold', [student, schedule.id]),
    ),
  );
  const rows = results.map(first);
  assert.equal(new Set(rows.map((row) => row.id)).size, 1);
  assert.equal(rows.filter((row) => !row.reused).length, 1);
  assert.equal(
    (new Date(`${rows[0].expires_at.replace(' ', 'T')}Z`) -
      new Date(`${rows[0].server_now.replace(' ', 'T')}Z`)) /
      1000,
    900,
  );
  await admin.execute(
    'UPDATE reservations SET expires_at = UTC_TIMESTAMP() + INTERVAL 8 MINUTE WHERE id = ?',
    [rows[0].id],
  );
  const [[before]] = await admin.execute('SELECT expires_at FROM reservations WHERE id = ?', [
    rows[0].id,
  ]);
  const repeated = first(await call('sp_reservation_hold', [student, schedule.id]));
  assert.equal(repeated.expires_at, before.expires_at);
  assert.equal(Number((await availability(schedule.id)).occupied), 1);
});

test('Solo el propietario puede cancelar y la cancelación libera el lugar inmediatamente', async () => {
  const schedule = await newSchedule(1);
  const reservation = first(await call('sp_reservation_hold', [student, schedule.id]));
  await assert.rejects(
    () => call('sp_reservation_cancel', [second, reservation.id]),
    (error) => error.sqlMessage === 'NOT_FOUND',
  );
  await call('sp_reservation_cancel', [student, reservation.id]);
  assert.equal(Number((await availability(schedule.id)).available), 1);
  await call('sp_reservation_hold', [second, schedule.id]);
  assert.equal(Number((await availability(schedule.id)).available), 0);
  await assert.rejects(
    () => call('sp_reservation_cancel', [student, reservation.id]),
    (error) => error.sqlMessage === 'RESERVATION_NOT_ACTIVE',
  );
});

test('Los apartados vencidos liberan cupo sin tareas programadas y permiten volver a reservar', async () => {
  const schedule = await newSchedule(1);
  const reservation = first(await call('sp_reservation_hold', [student, schedule.id]));
  await admin.execute(
    'UPDATE reservations SET expires_at = UTC_TIMESTAMP() - INTERVAL 1 SECOND WHERE id = ?',
    [reservation.id],
  );
  assert.equal(Number((await availability(schedule.id)).available), 1);
  const mine = (await call('sp_reservations_mine', [student, 1, 100]))[0].find(
    (row) => row.id === reservation.id,
  );
  assert.equal(mine.status, 'expired');
  const again = first(await call('sp_reservation_hold', [student, schedule.id]));
  assert.notEqual(again.id, reservation.id);
  assert.equal(Number((await availability(schedule.id)).occupied), 1);
});

test('Los lugares comprometidos protegen fechas, curso y reducciones de cupo; desactivar conserva reservas', async () => {
  const schedule = await newSchedule(2);
  const a = first(await call('sp_reservation_hold', [student, schedule.id]));
  await call('sp_reservation_hold', [second, schedule.id]);
  await assert.rejects(
    () => save(schedule, { capacity: 1 }),
    (error) => error.sqlMessage === 'CAPACITY_TOO_SMALL',
  );
  await assert.rejects(
    () => save(schedule, { end: sqlDate(future(20)) }),
    (error) => error.sqlMessage === 'SCHEDULE_COMMITTED',
  );
  await save(schedule, { capacity: 3, status: 'inactive' });
  const newcomer = await newStudent('nuevo');
  await assert.rejects(
    () => call('sp_reservation_hold', [newcomer, schedule.id]),
    (error) => error.sqlMessage === 'SCHEDULE_INACTIVE',
  );
  assert.equal(first(await call('sp_reservation_hold', [student, schedule.id])).id, a.id);
  assert.equal(
    (await call('sp_reservations_mine', [student, 1, 100]))[0].find((row) => row.id === a.id)
      .status,
    'held',
  );
  await call('sp_reservation_cancel', [student, a.id]);
});

test('Las inscripciones confirmadas conservan cupo aunque su antiguo plazo de apartado haya vencido', async () => {
  const schedule = await newSchedule(1);
  const reservation = first(await call('sp_reservation_hold', [student, schedule.id]));
  // Fixture de una futura confirmación de pago; no existe una ruta pública para confirmarla.
  await admin.execute(
    "UPDATE reservations SET status = 'confirmed', expires_at = UTC_TIMESTAMP() - INTERVAL 1 DAY WHERE id = ?",
    [reservation.id],
  );
  assert.equal(Number((await availability(schedule.id)).available), 0);
  await assert.rejects(
    () => call('sp_reservation_hold', [second, schedule.id]),
    (error) => error.sqlMessage === 'NO_SEATS',
  );
  await assert.rejects(
    () => call('sp_reservation_cancel', [student, reservation.id]),
    (error) => error.sqlMessage === 'RESERVATION_NOT_ACTIVE',
  );
  await assert.rejects(
    () =>
      save(schedule, { start: sqlDate(future(30)), end: sqlDate(future(30).plus({ hours: 1 })) }),
    (error) => error.sqlMessage === 'SCHEDULE_COMMITTED',
  );
});

test('El historial cancelado conserva las fechas originales cuando el horario se reprograma', async () => {
  const schedule = await newSchedule(1);
  const reservation = first(await call('sp_reservation_hold', [student, schedule.id]));
  await call('sp_reservation_cancel', [student, reservation.id]);
  await save(schedule, { start: sqlDate(future(40)), end: sqlDate(future(40).plus({ hours: 1 })) });
  const mine = (await call('sp_reservations_mine', [student, 1, 100]))[0].find(
    (row) => row.id === reservation.id,
  );
  assert.equal(mine.starts_at, schedule.start);
  assert.equal(mine.ends_at, schedule.end);
});

test('Las reservas preservan el precio y el título acordados aunque el curso cambie después', async () => {
  const schedule = await newSchedule(2);
  const reservation = first(await call('sp_reservation_hold', [student, schedule.id]));
  await call('sp_course_save', [
    actor,
    course,
    'course-booking',
    'Inglés actualizado 🚀',
    'Nueva descripción.',
    'Conversación con José.',
    '1999.50',
    'intermediate',
    'published',
  ]);
  const stored = (await call('sp_reservations_mine', [student, 1, 100]))[0].find(
    (row) => row.id === reservation.id,
  );
  assert.equal(stored.price_snapshot, '1299.99');
  assert.equal(stored.course_title_snapshot, 'Inglés para entrevistas ✨');
  assert.equal(
    first(await call('sp_reservation_hold', [second, schedule.id])).price_snapshot,
    '1999.50',
  );
});

test('Listados y filtros no exponen reservas ajenas ni ejecutan cadenas SQL', async () => {
  const mine = await call('sp_reservations_mine', [student, 1, 1]);
  assert.equal(mine[0].length, 1);
  assert.ok(Number(mine[1][0].total) > 1);
  for (const payload of [
    "' OR 1=1 --",
    "'; DROP TABLE reservations; --",
    "' UNION SELECT password_hash FROM users --",
  ]) {
    assert.equal((await call('sp_schedules_admin', [actor, null, payload, 1, 20]))[0].length, 0);
    assert.equal(
      (await call('sp_reservations_admin', [actor, null, '', payload, 1, 20]))[0].length,
      0,
    );
  }
  await assert.rejects(
    () => call('sp_reservations_admin', [student, null, '', '', 1, 20]),
    (error) => error.sqlMessage === 'FORBIDDEN',
  );
  await assert.rejects(
    () => call('sp_reservations_admin', [actor, null, '', '', 1, 50000]),
    (error) => error.sqlMessage === 'VALIDATION',
  );
  const cancelled = await call('sp_reservations_admin', [actor, null, 'cancelled', '', 1, 100]);
  assert.ok(cancelled[0].length > 0);
  assert.ok(cancelled[0].every((row) => row.status === 'cancelled'));
  const [[{ total }]] = await admin.query('SELECT COUNT(*) AS total FROM reservations');
  assert.ok(total > 0);
});

test('Cancelar y reservar desde conexiones simultáneas conserva un único lugar ocupado', async () => {
  const schedule = await newSchedule(1);
  const hold = first(await call('sp_reservation_hold', [student, schedule.id]));
  const results = await Promise.allSettled([
    executeProcedure(pool, 'sp_reservation_cancel', [student, hold.id]),
    executeProcedure(pool, 'sp_reservation_hold', [second, schedule.id]),
  ]);
  assert.equal(results[0].status, 'fulfilled');
  if (results[1].status === 'rejected') assert.equal(results[1].reason.sqlMessage, 'NO_SEATS');
  await call('sp_reservation_hold', [second, schedule.id]);
  assert.equal(Number((await availability(schedule.id)).occupied), 1);
});

test('HTTP y MySQL: crear horario, consultar cupos, apartar y cancelar con permisos y validaciones', async () => {
  const broker = createBroker({ logger: false });
  await broker.getLocalService('db').pool.end();
  broker.getLocalService('db').pool = createDatabasePool(runtimeConfig);
  broker.getLocalService('gateway').settings.port = 0;
  try {
    await broker.start();
    const base = `http://127.0.0.1:${broker.getLocalService('gateway').server.address().port}/api`;
    async function request(route, { method = 'GET', body, cookie } = {}) {
      const response = await fetch(`${base}${route}`, {
        method,
        headers: {
          Origin: config.origin,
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
    }
    const adminLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'admin-booking@example.invalid', password },
    });
    const learnerEmail = `http-booking-${suffix}@example.invalid`;
    await request('/auth/signup', {
      method: 'POST',
      body: {
        firstName: 'José',
        lastName: 'Pérez',
        email: learnerEmail,
        password,
        confirmPassword: password,
      },
    });
    const learner = await request('/auth/login', {
      method: 'POST',
      body: { email: learnerEmail, password },
    });
    const start = future(15).setZone('America/Mexico_City');
    const body = {
      courseId: course,
      startsAt: start.toFormat("yyyy-MM-dd'T'HH:mm"),
      endsAt: start.plus({ hours: 1 }).toFormat("yyyy-MM-dd'T'HH:mm"),
      capacity: 1,
      status: 'active',
    };
    assert.equal(
      (await request('/admin/schedules', { method: 'POST', cookie: learner.cookie, body })).status,
      403,
    );
    const created = await request('/admin/schedules', {
      method: 'POST',
      cookie: adminLogin.cookie,
      body,
    });
    assert.equal(created.status, 200);
    const scheduleId = created.data.id;
    const published = await request('/courses/course-booking/schedules?limit=100');
    assert.equal(published.status, 200);
    assert.equal(
      published.data.data.find((row) => row.id === scheduleId).starts_at,
      sqlDate(start),
    );
    assert.equal(
      (await request('/reservations', { method: 'POST', body: { scheduleId } })).status,
      401,
    );
    assert.equal(
      (
        await request('/reservations', {
          method: 'POST',
          cookie: learner.cookie,
          body: { scheduleId, userId: actor },
        })
      ).status,
      422,
    );
    assert.equal(
      (
        await request('/reservations', {
          method: 'POST',
          cookie: learner.cookie,
          body: { scheduleId: '1 OR 1=1' },
        })
      ).status,
      422,
    );
    const held = await request('/reservations', {
      method: 'POST',
      cookie: learner.cookie,
      body: { scheduleId },
    });
    assert.equal(held.status, 201);
    assert.equal(
      (
        await request('/reservations', {
          method: 'POST',
          cookie: learner.cookie,
          body: { scheduleId },
        })
      ).status,
      200,
    );
    const listed = await request('/reservations', { cookie: learner.cookie });
    assert.equal(listed.data.data.length, 1);
    assert.equal(listed.data.data[0].id, held.data.reservation.id);
    assert.equal(
      (await request(`/admin/reservations?scheduleId=${scheduleId}`, { cookie: adminLogin.cookie }))
        .data.total,
      1,
    );
    assert.equal((await request('/admin/reservations', { cookie: learner.cookie })).status, 403);
    assert.equal(
      (
        await request(`/reservations/${held.data.reservation.id}/cancel`, {
          method: 'POST',
          cookie: adminLogin.cookie,
          body: {},
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await request(`/reservations/${held.data.reservation.id}/cancel`, {
          method: 'POST',
          cookie: learner.cookie,
          body: {},
        })
      ).status,
      200,
    );
    assert.equal(
      (await request('/reservations', { cookie: learner.cookie })).data.data[0].status,
      'cancelled',
    );
  } finally {
    await broker.stop();
  }
});
