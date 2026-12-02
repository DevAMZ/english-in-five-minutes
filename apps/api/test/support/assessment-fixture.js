import { randomBytes } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import bcrypt from 'bcrypt';
import { config, projectRoot } from '../../src/config.js';
import { sqlStatements } from '../../src/lib/sql-script.js';
import { executeProcedure, first } from '../../src/repositories/procedures.js';
import { createDatabasePool } from '../../src/repositories/pool.js';
import { testAccount } from './mysql-account.js';

export const questions = (count = 5) =>
  Array.from({ length: count }, (_, i) => ({
    prompt: `Pregunta ${i + 1}: ¿cómo te presentas? ✨`,
    options: ['My name is Ana.', 'Good night.'],
    correctIndex: 0,
    explanation: '«My name is» sirve para presentarte. ✨',
  }));
export const answers = (count = 5, correct = count) =>
  Array.from({ length: count }, (_, i) => ({
    questionId: i + 1,
    optionIndex: i < correct ? 0 : 1,
  }));

export async function assessmentFixture() {
  if (!['localhost', '127.0.0.1', '::1'].includes(config.db.host))
    throw new Error('Las evaluaciones se prueban exclusivamente en MySQL local.');
  const database = `eifm_test_${randomBytes(6).toString('hex')}`,
    password = 'Contraseña de pruebas 2026';
  const db = { ...config.db, database, user: database, password: randomBytes(24).toString('hex') };
  let admin,
    runtime,
    pool,
    serial = 0;
  const close = async () => {
    await pool?.end();
    await runtime?.end();
    if (admin) {
      await admin.query(`DROP DATABASE IF EXISTS ${mysql.escapeId(database)}`);
      await admin.query(`DROP USER IF EXISTS ${testAccount(database)}`);
      await admin.end();
    }
  };
  try {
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
      .filter((f) => f.endsWith('.sql'))
      .sort())
      for (const statement of sqlStatements(
        await readFile(path.join(projectRoot, 'database/migrations', file), 'utf8'),
      ))
        await admin.query(statement);
    await admin.query(
      `CREATE USER ${testAccount(database)} IDENTIFIED BY ${mysql.escape(db.password)}`,
    );
    await admin.query(`GRANT EXECUTE ON ${mysql.escapeId(database)}.* TO ${testAccount(database)}`);
    runtime = await mysql.createConnection(db);
    await runtime.execute('CALL sp_connection_configure()');
    pool = createDatabasePool({ ...db, connectionLimit: 10, queueLimit: 100 });
    const call = (name, params) => executeProcedure(runtime, name, params),
      concurrent = (name, params) => executeProcedure(pool, name, params),
      hash = await bcrypt.hash(password, 12);
    const user = async (label) =>
      first(
        await call('sp_auth_signup', [
          'María',
          'Muñoz',
          `${label}-${++serial}@example.invalid`,
          null,
          hash,
        ]),
      ).id;
    const actor = await user('admin'),
      student = await user('alumno'),
      other = await user('otro');
    await admin.execute("UPDATE users SET role='superadmin' WHERE id=?", [actor]);
    const course = async () =>
      first(
        await call('sp_course_save', [
          actor,
          null,
          `assessment-${++serial}`,
          'Inglés de práctica ✨',
          'Practica para tu siguiente paso.',
          'Un curso de demostración para aprender inglés con confianza.',
          '10.00',
          'beginner',
          'published',
        ]),
      ).id;
    const enroll = async (courseId, userId = student) => {
      const date = (time) => new Date(time).toISOString().slice(0, 19).replace('T', ' '),
        start = Date.now() + 864000000 + ++serial * 60000;
      const schedule = first(
        await call('sp_schedule_save', [
          actor,
          null,
          courseId,
          date(start),
          date(start + 3600000),
          100,
          'active',
        ]),
      ).id;
      const reservation = first(await call('sp_reservation_hold', [userId, schedule])).id;
      const order = `eifm_${randomBytes(16).toString('hex')}`,
        provider = `tr${randomBytes(10).toString('hex')}`;
      await call('sp_payment_begin', [userId, reservation, order]);
      await call('sp_payment_apply', [
        order,
        provider,
        '10.00',
        'MXN',
        'completed',
        null,
        '1111',
        'visa',
      ]);
      await call('sp_payment_verify', [order, provider, '10.00', 'MXN', 'completed', false]);
      return { order, provider, reservation };
    };
    const content = async (courseId, completed = true) => {
      const mod = first(
        await call('sp_learning_module_save', [
          actor,
          null,
          courseId,
          'Módulo inicial',
          1,
          'published',
        ]),
      ).id;
      const lesson = first(
        await call('sp_learning_lesson_save', [
          actor,
          null,
          mod,
          'Lección de práctica',
          1,
          'Practica cómo presentarte en inglés con una frase sencilla. ✨',
          null,
          'published',
        ]),
      ).id;
      if (completed) await call('sp_learning_progress_save', [student, lesson, true]);
      return { mod, lesson };
    };
    const save = (courseId, qs = questions(), revision = 0, status = 'published') =>
      call('sp_assessment_save', [
        actor,
        courseId,
        revision,
        'Evaluación final ✨',
        status,
        JSON.stringify(qs),
      ]);
    const ready = async (qs = questions()) => {
      const c = await course();
      const enrollment = await enroll(c);
      const lessons = await content(c);
      await save(c, qs);
      return { course: c, enrollment, ...lessons };
    };
    return {
      database,
      db,
      password,
      admin,
      runtime,
      pool,
      call,
      concurrent,
      actor,
      student,
      other,
      course,
      enroll,
      content,
      save,
      ready,
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
