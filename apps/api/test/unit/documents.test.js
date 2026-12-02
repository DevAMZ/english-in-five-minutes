import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  certificateSchema,
  certificateMailSchema,
  receiptMailSchema,
  revokeSchema,
  certificatesAdminSchema,
} from '../../src/validators/documents.js';
import { smtpError } from '../../src/lib/smtp.js';
import { certificatePdf, receiptPdf } from '../../src/lib/document-pdf.js';

test('Los contratos de documentos rechazan destinatarios, notas, nombres, importes e identificadores del cliente', () => {
  const folio = 'a'.repeat(64),
    requestId = randomUUID();
  assert.ok(certificateMailSchema.safeParse({ folio, requestId }).success);
  for (const extra of [
    { to: 'other@example.invalid' },
    { name: 'Otro nombre' },
    { score: 100 },
    { userId: 1 },
  ])
    assert.equal(certificateMailSchema.safeParse({ folio, requestId, ...extra }).success, false);
  assert.equal(certificateSchema.safeParse({ folio: "'; DROP TABLE users; --" }).success, false);
  assert.equal(
    receiptMailSchema.safeParse({ orderId: 'eifm_' + 'b'.repeat(32), requestId, amount: 1 })
      .success,
    false,
  );
  assert.equal(revokeSchema.safeParse({ folio, reason: '   ' }).success, false);
  assert.equal(certificatesAdminSchema.safeParse({ limit: 50000 }).success, false);
});
test('La clasificación SMTP conserva la incertidumbre de desconexiones y distingue rechazos definitivos', () => {
  for (const code of ['ETIMEDOUT', 'ECONNRESET', 'ESOCKET'])
    assert.equal(smtpError({ code }).definitive, false);
  assert.equal(smtpError({ code: 'EAUTH' }).definitive, true);
  assert.equal(smtpError({ code: 'EENVELOPE', responseCode: 550 }).definitive, true);
});
test('PDFKit genera documentos acotados con nombres extensos, acentos y emojis; el comprobante admite notas largas de puntos', async () => {
  const certificate = {
    folio: 'a'.repeat(64),
    student_name_snapshot: 'María José Muñoz García '.repeat(9).slice(0, 201),
    course_title_snapshot: 'Inglés para tu siguiente paso ✨',
    issuer_snapshot: 'English in Five Minutes',
    score_snapshot: 80,
    issued_at: '2026-11-19 18:00:00',
    environment: 'local',
  };
  const pdf = await certificatePdf(
    certificate,
    `http://localhost:5173/verificar-constancia/${certificate.folio}`,
  );
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.length < 2 * 1024 * 1024);
  assert.match(pdf.subarray(-100).toString(), /%%EOF/);
  const receipt = await receiptPdf({
    order_id: 'eifm_' + 'b'.repeat(32),
    provider_id: 'tr_de_prueba',
    reservation_id: 1,
    student_name: 'José García',
    course_title_snapshot: certificate.course_title_snapshot,
    amount: '1299.00',
    currency: 'MXN',
    payment_method: 'card',
    card_brand: 'Visa',
    card_last4: '1111',
    paid_at: '2026-11-19 18:00:00',
    starts_at: '2026-12-01 18:00:00',
    points_used: 300,
    points_paid_amount: 300,
    points_caption: 'Puntos de práctica. ✨ '.repeat(45),
  });
  assert.equal(receipt.subarray(0, 5).toString(), '%PDF-');
  assert.ok(receipt.length < 2 * 1024 * 1024);
});
