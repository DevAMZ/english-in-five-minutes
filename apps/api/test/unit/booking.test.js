import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../../src/validators/index.js';
import {
  scheduleSchema,
  holdSchema,
  cancelSchema,
  reservationsAdminSchema,
  toUtcSql,
} from '../../src/validators/booking.js';

const schedule = {
  courseId: 1,
  startsAt: '2030-01-15T10:00',
  endsAt: '2030-01-15T11:00',
  capacity: 10,
  status: 'active',
};
test('Los horarios rechazan cupos no positivos, fracciones, booleanos e inyección SQL', () => {
  for (const capacity of [0, -1, 1.5, true, '', null, '1 OR 1=1', 2147483648]) {
    assert.throws(() => validate(scheduleSchema, { ...schedule, capacity }));
  }
  assert.equal(validate(scheduleSchema, { ...schedule, capacity: '10' }).capacity, 10);
});
test('Las fechas deben existir y el fin debe ser posterior al inicio', () => {
  assert.throws(() => validate(scheduleSchema, { ...schedule, startsAt: '0000-01-01T10:00' }));
  assert.throws(() => validate(scheduleSchema, { ...schedule, startsAt: '2030-02-31T10:00' }));
  assert.throws(() => validate(scheduleSchema, { ...schedule, endsAt: schedule.startsAt }));
  assert.throws(() => validate(scheduleSchema, { ...schedule, endsAt: '2030-01-15T09:00' }));
  assert.throws(() => validate(scheduleSchema, { ...schedule, startsAt: '2030-01-15T10:00Z' }));
});
test('La hora de Ciudad de México se convierte a UTC sin depender de la zona del servidor', () => {
  assert.equal(toUtcSql('2026-11-01T10:00'), '2026-11-01 16:00:00');
});
test('Las reservas rechazan actor, precio o estado enviados por el cliente', () => {
  for (const extra of [{ userId: 1 }, { price: '0.01' }, { status: 'confirmed' }]) {
    assert.throws(() => validate(holdSchema, { scheduleId: 1, ...extra }));
  }
  assert.throws(() => validate(holdSchema, { scheduleId: '1; DROP TABLE reservations' }));
  assert.throws(() => validate(cancelSchema, { id: true }));
});
test('Los filtros de reservas rechazan estados arbitrarios y paginación masiva', () => {
  assert.throws(() => validate(reservationsAdminSchema, { status: "held' OR 1=1 --" }));
  assert.throws(() => validate(reservationsAdminSchema, { limit: 50000 }));
  assert.equal(validate(reservationsAdminSchema, { status: 'expired' }).status, 'expired');
});
