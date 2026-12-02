import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { certificatePdf, receiptPdf } from '../src/lib/document-pdf.js';

const folder = new URL('../../../output/pdf/', import.meta.url);
await mkdir(folder, { recursive: true });
const certificate = {
  folio: 'a'.repeat(64),
  student_name_snapshot: 'María José Muñoz García',
  course_title_snapshot: 'Tu primer paso en inglés ✨',
  issuer_snapshot: 'English in Five Minutes',
  score_snapshot: 80,
  issued_at: '2026-11-19 18:00:00',
  environment: 'local',
};
const receipt = {
  order_id: `eifm_${'b'.repeat(32)}`,
  provider_id: 'tr_cargo_demostracion',
  reservation_id: 1,
  student_name: certificate.student_name_snapshot,
  course_title_snapshot: certificate.course_title_snapshot,
  amount: '1299.00',
  currency: 'MXN',
  payment_method: 'card',
  installments: 1,
  card_brand: 'Visa',
  card_last4: '1111',
  paid_at: '2026-11-19 17:55:00',
  starts_at: '2026-12-01 00:00:00',
};
await writeFile(
  new URL('constancia-ejemplo.pdf', folder),
  await certificatePdf(
    certificate,
    `http://127.0.0.1:5173/verificar-constancia/${certificate.folio}`,
  ),
);
await writeFile(new URL('comprobante-ejemplo.pdf', folder), await receiptPdf(receipt));
const qa = new URL('../../../tmp/pdfs/', import.meta.url);
await mkdir(qa, { recursive: true });
await writeFile(
  new URL('constancia-nombre-largo.pdf', qa),
  await certificatePdf(
    {
      ...certificate,
      student_name_snapshot: 'María José Muñoz García '.repeat(10).slice(0, 201),
      course_title_snapshot: 'Inglés para conversaciones profesionales ✨ '.repeat(3).slice(0, 120),
    },
    `http://127.0.0.1:5173/verificar-constancia/${certificate.folio}`,
  ),
);
await writeFile(
  new URL('comprobante-puntos-largo.pdf', qa),
  await receiptPdf({
    ...receipt,
    points_used: 300,
    points_paid_amount: '300.00',
    points_caption: 'Puntos de prueba aplicados a la inscripción. ✨ '.repeat(25).slice(0, 1000),
  }),
);
console.log(`PDF de muestra generados con datos ficticios: ${fileURLToPath(folder)}`);
