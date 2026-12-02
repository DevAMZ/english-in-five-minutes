import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { assessmentFixture, answers } from '../support/assessment-fixture.js';
import { first } from '../../src/repositories/procedures.js';
import { createBroker } from '../../src/broker.js';
import { createDatabasePool } from '../../src/repositories/pool.js';
import { config } from '../../src/config.js';
import { startSmtpServer } from '../support/smtp-server.js';
let f;
before(async () => {
  f = await assessmentFixture();
});
after(async () => {
  await f?.close();
});
const token = () => randomBytes(32).toString('hex');
const reject = (fn, code) => assert.rejects(fn, (e) => e.sqlMessage === code);
const issue = async (course, user = f.student) =>
  first(
    await f.call('sp_certificate_issue', [
      user,
      course,
      token(),
      'English in Five Minutes',
      'local',
    ]),
  );
async function passedCourse() {
  const ready = await f.ready();
  const attempt = first(await f.call('sp_assessment_start', [f.student, ready.course])).id;
  await f.call('sp_assessment_submit', [f.student, attempt, JSON.stringify(answers(5, 4))]);
  return { ...ready, attempt };
}
async function readyCertificate() {
  const ready = await passedCourse();
  return { ...ready, certificate: await issue(ready.course) };
}
const mail = (folio, key = randomUUID()) =>
  f.call('sp_document_mail_begin', [f.student, 'certificate', folio, key]);

test('La constancia exige inscripción válida, lecciones y aprobación; un administrador no omite los requisitos de su propio curso', async () => {
  const c = await f.course();
  await reject(() => issue(c), 'LEARNING_ACCESS_REQUIRED');
  await f.enroll(c);
  await reject(() => issue(c), 'CERTIFICATE_REQUIREMENTS');
  await f.content(c);
  await reject(() => issue(c), 'CERTIFICATE_REQUIREMENTS');
  await f.save(c);
  const attempt = first(await f.call('sp_assessment_start', [f.student, c])).id;
  await f.call('sp_assessment_submit', [f.student, attempt, JSON.stringify(answers(5, 3))]);
  await reject(() => issue(c), 'CERTIFICATE_REQUIREMENTS');
  await reject(() => issue(c, f.actor), 'LEARNING_ACCESS_REQUIRED');
});

test('Veinte solicitudes de emisión crean una constancia y un evento; reutilizar conserva folio y primera calificación aprobada', async () => {
  const ready = await passedCourse();
  const all = await Promise.all(
    Array.from({ length: 20 }, () =>
      f.concurrent('sp_certificate_issue', [
        f.student,
        ready.course,
        token(),
        'English in Five Minutes',
        'local',
      ]),
    ),
  );
  const folios = new Set(all.map((sets) => first(sets).folio));
  assert.equal(folios.size, 1);
  const certificate = first(all[0]);
  assert.equal(Number(certificate.score_snapshot), 80);
  const later = first(await f.call('sp_assessment_start', [f.student, ready.course])).id;
  await f.call('sp_assessment_submit', [f.student, later, JSON.stringify(answers())]);
  const reused = await issue(ready.course);
  assert.equal(reused.folio, certificate.folio);
  assert.equal(reused.attempt_id, ready.attempt);
  const [[audit]] = await f.admin.execute(
    "SELECT COUNT(*) AS total FROM audit_logs WHERE action='certificate.issued' AND entity_id=?",
    [certificate.id],
  );
  assert.equal(audit.total, 1);
});

test('Editar perfil, curso y contenido no modifica la constancia histórica ni obliga a repetir lecciones añadidas', async () => {
  const { course, mod, certificate } = await readyCertificate();
  await f.call('sp_user_profile', [f.student, 'José María', 'García Muñoz', '']);
  await f.admin.execute('UPDATE courses SET title=? WHERE id=?', [
    'Curso con nuevo título ✨',
    course,
  ]);
  await f.call('sp_learning_lesson_save', [
    f.actor,
    null,
    mod,
    'Nueva lección publicada',
    2,
    'Esta lección se añadió después de la emisión de la constancia.',
    null,
    'published',
  ]);
  const reused = await issue(course);
  assert.equal(reused.folio, certificate.folio);
  assert.equal(reused.student_name_snapshot, certificate.student_name_snapshot);
  assert.equal(reused.course_title_snapshot, certificate.course_title_snapshot);
  assert.equal(reused.issued_at, certificate.issued_at);
});

test('El acceso privado exige propiedad o administración; la consulta pública únicamente revela los campos abreviados acordados', async () => {
  const { certificate } = await readyCertificate();
  await reject(() => f.call('sp_certificate_get', [f.other, certificate.folio]), 'FORBIDDEN');
  assert.equal(
    first(await f.call('sp_certificate_get', [f.actor, certificate.folio])).id,
    certificate.id,
  );
  const row = first(await f.call('sp_certificate_verify', [certificate.folio]));
  assert.deepEqual(Object.keys(row).sort(), [
    'course_title',
    'folio',
    'is_valid',
    'issued_at',
    'student_initials',
  ]);
  assert.ok(!row.student_initials.includes(certificate.student_name_snapshot));
  assert.equal(row.is_valid, 1);
  await reject(() => f.call('sp_certificates_admin', [f.student, '', '', 1, 20]), 'FORBIDDEN');
  assert.equal((await f.call('sp_certificates_admin', [f.actor, '', '', 1, 1]))[0].length, 1);
  await reject(() => f.call('sp_certificates_admin', [f.actor, '', '', 1, 50000]), 'VALIDATION');
});

test('Una devolución revoca automáticamente la última inscripción válida; una segunda compra del mismo curso la conserva', async () => {
  const one = await readyCertificate();
  await f.call('sp_payment_verify', [
    one.enrollment.order,
    one.enrollment.provider,
    '10.00',
    'MXN',
    'refunded',
    true,
  ]);
  let state = first(await f.call('sp_certificate_get', [f.student, one.certificate.folio]));
  assert.equal(state.is_valid, 0);
  assert.equal(state.status, 'revoked');
  await reject(() => mail(one.certificate.folio), 'DOCUMENT_UNAVAILABLE');
  const two = await readyCertificate();
  const replacement = await f.enroll(two.course);
  await f.call('sp_payment_verify', [
    two.enrollment.order,
    two.enrollment.provider,
    '10.00',
    'MXN',
    'refunded',
    true,
  ]);
  state = first(await f.call('sp_certificate_get', [f.student, two.certificate.folio]));
  assert.equal(state.is_valid, 1);
  await f.call('sp_payment_verify', [
    replacement.order,
    replacement.provider,
    '10.00',
    'MXN',
    'refunded',
    true,
  ]);
  assert.equal(
    first(await f.call('sp_certificate_get', [f.student, two.certificate.folio])).status,
    'revoked',
  );
});

test('Devolver un curso no revoca permanentemente la constancia de otro curso con una devolución aún pendiente', async () => {
  const a = await readyCertificate(),
    b = await readyCertificate();
  await f.admin.execute(
    "UPDATE payment_orders SET status='review',reason='provider_status' WHERE order_id=?",
    [b.enrollment.order],
  );
  await f.call('sp_refund_begin', [
    f.actor,
    b.enrollment.order,
    'Solicitud en revisión de prueba.',
  ]);
  await f.call('sp_payment_verify', [
    a.enrollment.order,
    a.enrollment.provider,
    '10.00',
    'MXN',
    'refunded',
    true,
  ]);
  assert.equal(
    first(await f.call('sp_certificate_get', [f.student, a.certificate.folio])).status,
    'revoked',
  );
  const other = first(await f.call('sp_certificate_get', [f.student, b.certificate.folio]));
  assert.equal(other.status, 'active');
  assert.equal(other.is_valid, 0);
});

test('La revocación administrativa exige rol y motivo, se conserva tras reintentar y no expone el motivo en el QR', async () => {
  const { certificate } = await readyCertificate();
  await reject(
    () => f.call('sp_certificate_revoke', [f.student, certificate.folio, 'Motivo de prueba']),
    'FORBIDDEN',
  );
  await reject(
    () => f.call('sp_certificate_revoke', [f.actor, certificate.folio, '']),
    'VALIDATION',
  );
  const reason = "Revisión académica '; DROP TABLE users; -- ✨";
  await f.call('sp_certificate_revoke', [f.actor, certificate.folio, reason]);
  await f.call('sp_certificate_revoke', [f.actor, certificate.folio, 'Otro motivo']);
  const row = first(await f.call('sp_certificate_get', [f.student, certificate.folio]));
  assert.equal(row.revoked_reason, reason);
  assert.equal(first(await f.call('sp_certificate_verify', [certificate.folio])).is_valid, 0);
});

test('Emitir y confirmar una devolución simultáneamente nunca deja una constancia vigente sin inscripción', async () => {
  for (let i = 0; i < 5; i++) {
    const { course, enrollment } = await passedCourse();
    const results = await Promise.allSettled([
      f.concurrent('sp_certificate_issue', [
        f.student,
        course,
        token(),
        'English in Five Minutes',
        'local',
      ]),
      f.concurrent('sp_payment_verify', [
        enrollment.order,
        enrollment.provider,
        '10.00',
        'MXN',
        'refunded',
        true,
      ]),
    ]);
    assert.equal(results[1].status, 'fulfilled');
    if (results[0].status === 'fulfilled') {
      const c = first(results[0].value);
      assert.equal(first(await f.call('sp_certificate_get', [f.student, c.folio])).is_valid, 0);
    } else assert.equal(results[0].reason.sqlMessage, 'LEARNING_ACCESS_REQUIRED');
  }
});

test('Veinte solicitudes de correo con la misma clave reservan un único envío y el destinatario sale del perfil', async () => {
  const { certificate } = await readyCertificate(),
    key = randomUUID();
  const deliveries = await Promise.all(
    Array.from({ length: 20 }, () =>
      f.concurrent('sp_document_mail_begin', [f.student, 'certificate', certificate.folio, key]),
    ),
  );
  assert.equal(deliveries.filter((sets) => first(sets).created).length, 1);
  const row = first(deliveries[0]);
  const [[u]] = await f.admin.execute('SELECT email FROM users WHERE id=?', [f.student]);
  assert.equal(row.recipient, u.email);
  await reject(
    () =>
      f.call('sp_document_mail_begin', [f.other, 'certificate', certificate.folio, randomUUID()]),
    'FORBIDDEN',
  );
  await reject(() => mail(certificate.folio), 'DOCUMENT_MAIL_COOLDOWN');
});

test('Los límites de cinco minutos y tres por día son persistentes; un envío pendiente nunca se relanza al consultarlo', async () => {
  const { certificate } = await readyCertificate();
  const fixed = Date.parse('2030-05-10T12:00:00Z') / 1000;
  await f.runtime.query(`SET timestamp=${fixed}`);
  try {
    const keys = [];
    for (let i = 0; i < 3; i++) {
      const key = randomUUID();
      keys.push(key);
      const d = first(await mail(certificate.folio, key));
      assert.equal(d.created, 1);
      const repeated = first(await mail(certificate.folio, key));
      assert.equal(repeated.created, 0);
      assert.equal(repeated.status, 'pending');
      await f.admin.execute('UPDATE document_mail_requests SET reserved_at=? WHERE id=?', [
        '2030-05-10 11:00:00',
        d.id,
      ]);
    }
    await reject(() => mail(certificate.folio), 'DOCUMENT_MAIL_LIMIT');
    const old = first(await mail(certificate.folio, keys[0]));
    assert.equal(old.created, 0);
    assert.equal(old.status, 'unknown');
  } finally {
    await f.runtime.query('SET timestamp=DEFAULT');
  }
});

test('Los comprobantes aceptan tarjeta, Paynet y SPEI confirmados y se bloquean tras una devolución', async () => {
  for (const method of ['card', 'store', 'bank_account']) {
    const c = await f.course(),
      e = await f.enroll(c);
    await f.admin.execute('UPDATE payment_orders SET payment_method=? WHERE order_id=?', [
      method,
      e.order,
    ]);
    const row = first(await f.call('sp_receipt_get', [f.student, e.order]));
    assert.equal(row.payment_method, method);
    await reject(() => f.call('sp_receipt_get', [f.other, e.order]), 'FORBIDDEN');
    await f.call('sp_payment_verify', [e.order, e.provider, '10.00', 'MXN', 'refunded', true]);
    await reject(() => f.call('sp_receipt_get', [f.student, e.order]), 'RECEIPT_UNAVAILABLE');
  }
});

test('HTTP: PDF privado, descarga binaria, consulta pública mínima y correo adjunto a SMTP simulado sin duplicados', async () => {
  const { course, certificate, enrollment } = await readyCertificate();
  const smtp = await startSmtpServer();
  const previous = {};
  const settings = {
    MAIL_TRANSPORT: 'smtp',
    MAIL_FROM: 'Academia <academia@example.invalid>',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String(smtp.port),
    SMTP_SECURE: 'false',
    SMTP_USER: 'sender@example.invalid',
    SMTP_PASSWORD: 'test-password',
  };
  for (const [key, value] of Object.entries(settings)) {
    previous[key] = process.env[key];
    process.env[key] = value;
  }
  const broker = createBroker({ logger: false });
  const db = broker.getLocalService('db');
  await db.pool.end();
  db.pool = createDatabasePool(f.db);
  broker.getLocalService('gateway').settings.port = 0;
  try {
    await broker.start();
    const base = `http://127.0.0.1:${broker.getLocalService('gateway').server.address().port}/api`;
    const request = (url, { method = 'GET', body, cookie } = {}) =>
      fetch(base + url, {
        method,
        headers: {
          Origin: config.origin,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(cookie ? { Cookie: cookie } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    const [[u]] = await f.admin.execute('SELECT email FROM users WHERE id=?', [f.student]);
    const login = await request('/auth/login', {
      method: 'POST',
      body: { email: u.email, password: f.password },
    });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    assert.equal(login.status, 200);
    const url = `/certificates/${certificate.folio}`;
    assert.equal((await request(url + '/pdf')).status, 401);
    const pdf = await request(url + '/pdf', { cookie });
    assert.equal(pdf.status, 200);
    assert.match(pdf.headers.get('content-type'), /application\/pdf/);
    assert.match(pdf.headers.get('cache-control'), /no-store/);
    assert.match(pdf.headers.get('content-disposition'), /^attachment;/);
    assert.equal(
      Buffer.from(await pdf.arrayBuffer())
        .subarray(0, 5)
        .toString(),
      '%PDF-',
    );
    const publicData = await (await request(`/public/certificates/${certificate.folio}`)).json();
    assert.equal(publicData.certificate.is_valid, true);
    assert.equal(Object.hasOwn(publicData.certificate, 'score_snapshot'), false);
    const key = randomUUID();
    const mailed = await request(url + '/email', {
      method: 'POST',
      cookie,
      body: { requestId: key },
    });
    assert.equal(mailed.status, 200);
    assert.equal((await mailed.json()).delivery.status, 'accepted');
    await request(url + '/email', { method: 'POST', cookie, body: { requestId: key } });
    assert.equal(smtp.messages.length, 1);
    const message = smtp.messages[0];
    assert.equal(message.to, u.email);
    assert.match(message.raw, /application\/pdf/);
    const part = message.raw.split(/--[^\r\n]+\r\n/).find((p) => p.includes('application/pdf'));
    const attachment = Buffer.from(
      part.split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\s/g, ''),
      'base64',
    );
    assert.equal(attachment.subarray(0, 5).toString(), '%PDF-');
    assert.equal(
      (
        await request(url + '/email', {
          method: 'POST',
          cookie,
          body: { requestId: randomUUID(), to: 'other@example.invalid' },
        })
      ).status,
      422,
    );
    const receipt = await request(`/payments/${enrollment.order}/receipt/pdf`, { cookie });
    assert.equal(receipt.status, 200);
    assert.equal(
      Buffer.from(await receipt.arrayBuffer())
        .subarray(0, 5)
        .toString(),
      '%PDF-',
    );
    smtp.dropAfterAccept = true;
    const lostKey = randomUUID(),
      mailUrl = `/payments/${enrollment.order}/receipt/email`;
    const uncertain = await request(mailUrl, {
      method: 'POST',
      cookie,
      body: { requestId: lostKey },
    });
    assert.equal(uncertain.status, 202);
    assert.equal((await uncertain.json()).delivery.status, 'unknown');
    assert.equal(smtp.messages.length, 2);
    const retry = await request(mailUrl, { method: 'POST', cookie, body: { requestId: lostKey } });
    assert.equal((await retry.json()).delivery.status, 'unknown');
    assert.equal(smtp.messages.length, 2);
    await f.call('sp_certificate_revoke', [f.actor, certificate.folio, 'Revocación de prueba.']);
    assert.equal((await request(url + '/pdf', { cookie })).status, 409);
    assert.equal(
      (await request(`/learning/courses/${course}/certificate`, { cookie })).status,
      200,
    );
  } finally {
    await broker.stop();
    await smtp.close();
    for (const [key, value] of Object.entries(previous))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  }
});
