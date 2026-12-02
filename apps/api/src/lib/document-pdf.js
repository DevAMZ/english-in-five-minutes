import { PDFDocument } from 'pdfkit';
import QRCode from 'qrcode';
import { createRequire } from 'node:module';
import { DateTime } from 'luxon';

const require = createRequire(import.meta.url);
const colors = {
  ink: '#123747',
  muted: '#526C79',
  cyan: '#13C2E4',
  line: '#D8E9EF',
  pale: '#F4FBFD',
};
const segmenter = new Intl.Segmenter('es', { granularity: 'grapheme' });
const fonts = new Map();
const measurements = new WeakMap();
function fontPath(script, bold) {
  const name =
    script === 'emoji'
      ? '@fontsource/noto-emoji/files/noto-emoji-emoji-400-normal.woff'
      : `@fontsource/noto-sans/files/noto-sans-${script}-${bold ? 700 : 400}-normal.woff`;
  return require.resolve(name);
}
function font(doc, value, bold = false) {
  const cp = value.codePointAt(0);
  const script = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(value)
    ? 'emoji'
    : /\p{Script=Cyrillic}/u.test(value)
      ? 'cyrillic'
      : /\p{Script=Greek}/u.test(value)
        ? 'greek'
        : cp >= 0x100 && cp < 0x2000 && ![0x131, 0x152, 0x153].includes(cp)
          ? 'latin-ext'
          : 'latin';
  const key = `${script}-${bold ? 'bold' : 'regular'}`;
  if (!fonts.has(key)) fonts.set(key, fontPath(script, bold));
  doc.font(fonts.get(key));
}
function runs(value) {
  const parts = [];
  for (const { segment } of segmenter.segment(String(value).normalize('NFC'))) parts.push(segment);
  return parts;
}
function width(doc, value, size, bold) {
  if (!measurements.has(doc)) measurements.set(doc, new Map());
  const cache = measurements.get(doc);
  return runs(value).reduce((sum, part) => {
    const key = `${size}:${bold}:${part}`;
    if (!cache.has(key)) {
      font(doc, part, bold);
      cache.set(key, doc.fontSize(size).widthOfString(part));
    }
    return sum + cache.get(key);
  }, 0);
}
function lines(doc, value, maxWidth, size, bold) {
  const result = [];
  for (const paragraph of String(value).split('\n')) {
    let line = '';
    for (const word of paragraph.match(/\S+\s*/gu) || ['']) {
      if (line && width(doc, line + word, size, bold) > maxWidth) {
        result.push(line.trimEnd());
        line = '';
      }
      for (const part of runs(word)) {
        if (line && width(doc, line + part, size, bold) > maxWidth) {
          result.push(line.trimEnd());
          line = '';
        }
        line += part;
      }
    }
    result.push(line.trimEnd());
  }
  return result;
}
function line(doc, value, x, y, size, bold, color) {
  doc.fillColor(color).fontSize(size);
  let pos = x;
  // La selección por grafema mantiene acentos y emojis con fuentes locales incrustadas.
  for (const part of runs(value)) {
    font(doc, part, bold);
    doc.fontSize(size).text(part, pos, y, { lineBreak: false });
    pos += doc.widthOfString(part);
  }
}
function block(
  doc,
  value,
  x,
  y,
  maxWidth,
  height,
  { size = 14, minSize = size, bold = false, color = colors.ink, align = 'left' } = {},
) {
  let wrapped;
  do {
    wrapped = lines(doc, value, maxWidth, size, bold);
    if (wrapped.length * size * 1.45 <= height) break;
    size--;
  } while (size >= minSize);
  if (size < minSize) throw new Error('El texto no cabe en el diseño del PDF.');
  for (const [i, text] of wrapped.entries()) {
    const offset = align === 'center' ? (maxWidth - width(doc, text, size, bold)) / 2 : 0;
    line(doc, text, x + Math.max(0, offset), y + i * size * 1.45, size, bold, color);
  }
  return wrapped.length * size * 1.45;
}
function brand(doc, x = 52, y = 46) {
  doc.roundedRect(x, y, 52, 52, 14).fill(colors.cyan);
  block(doc, '5′', x + 8, y + 5, 38, 45, { size: 28, bold: true });
  block(doc, 'English in', x + 66, y + 2, 220, 22, { size: 11 });
  block(doc, 'Five Minutes.', x + 66, y + 20, 250, 30, { size: 18, bold: true });
}
function date(value, time = false) {
  const parsed = DateTime.fromSQL(value, { zone: 'utc' })
    .setZone('America/Mexico_City')
    .setLocale('es');
  if (!parsed.isValid) throw new Error('La fecha del documento no es válida.');
  return parsed.toFormat(time ? 'd LLL yyyy · HH:mm' : "d 'de' LLLL 'de' yyyy");
}
function create(size, title, issued) {
  const doc = new PDFDocument({
    size: 'LETTER',
    layout: size,
    margin: 0,
    bufferPages: true,
    info: {
      Title: title,
      Author: 'English in Five Minutes',
      CreationDate: new Date(issued.replace(' ', 'T') + 'Z'),
    },
  });
  const chunks = [];
  let total = 0;
  const output = new Promise((resolve, reject) => {
    doc.on('data', (chunk) => {
      total += chunk.length;
      if (total > 2 * 1024 * 1024) {
        reject(new Error('El PDF supera el tamaño permitido.'));
        doc.destroy();
      } else chunks.push(chunk);
    });
    doc.once('error', reject);
    doc.once('end', () => resolve(Buffer.concat(chunks)));
  });
  // Evita promesas rechazadas sin observador si el diseño falla antes de finalizar.
  output.catch(() => {});
  return { doc, output };
}
export async function certificatePdf(certificate, verificationUrl) {
  const { doc, output } = create('landscape', 'Constancia de finalización', certificate.issued_at);
  try {
    doc.rect(0, 0, 792, 612).fill('#FFFFFF');
    doc.rect(25, 25, 742, 562).lineWidth(1).stroke(colors.line);
    doc.rect(25, 25, 7, 562).fill(colors.cyan);
    brand(doc);
    block(doc, 'CONSTANCIA DE FINALIZACIÓN', 410, 58, 330, 35, {
      size: 11,
      bold: true,
      color: '#05758C',
      align: 'center',
    });
    doc.moveTo(52, 119).lineTo(740, 119).stroke(colors.line);
    block(doc, 'Un paso más. Un logro que te acompaña.', 66, 147, 660, 28, {
      size: 13,
      color: colors.muted,
      align: 'center',
    });
    block(doc, 'SE OTORGA A', 66, 192, 660, 20, {
      size: 9,
      bold: true,
      color: '#05758C',
      align: 'center',
    });
    block(doc, certificate.student_name_snapshot, 66, 218, 660, 86, {
      size: 34,
      minSize: 15,
      bold: true,
      align: 'center',
    });
    block(doc, 'Por completar las lecciones y aprobar la evaluación del curso', 66, 316, 660, 26, {
      size: 12,
      color: colors.muted,
      align: 'center',
    });
    block(doc, certificate.course_title_snapshot, 66, 350, 660, 64, {
      size: 23,
      minSize: 14,
      bold: true,
      align: 'center',
    });
    doc.roundedRect(314, 428, 164, 38, 12).fill(colors.pale);
    block(doc, `Calificación: ${Number(certificate.score_snapshot)} %`, 320, 437, 152, 24, {
      size: 12,
      bold: true,
      align: 'center',
    });
    block(doc, certificate.issuer_snapshot, 61, 493, 480, 28, { size: 12, bold: true });
    block(doc, `Emitida el ${date(certificate.issued_at)}`, 61, 519, 480, 23, {
      size: 10,
      color: colors.muted,
    });
    block(doc, `Folio: ${certificate.folio}`, 61, 544, 540, 23, { size: 7, color: colors.muted });
    const qr = await QRCode.toBuffer(verificationUrl, {
      type: 'png',
      width: 220,
      margin: 2,
      errorCorrectionLevel: 'M',
    });
    doc.image(qr, 642, 448, { width: 88, height: 88 });
    doc.link(642, 448, 88, 88, verificationUrl);
    block(doc, 'Consulta la vigencia', 620, 542, 135, 18, {
      size: 8,
      color: colors.muted,
      align: 'center',
    });
    if (certificate.environment !== 'production')
      block(
        doc,
        `DOCUMENTO DE PRUEBA · ENTORNO ${certificate.environment === 'local' ? 'LOCAL' : 'SANDBOX'}`,
        61,
        573,
        670,
        14,
        { size: 7, color: colors.muted, align: 'center' },
      );
    doc.end();
    return await output;
  } catch (error) {
    doc.destroy();
    throw error;
  }
}
export async function receiptPdf(payment, environment = 'local') {
  const { doc, output } = create('portrait', 'Comprobante de pago', payment.paid_at);
  const money = (value) =>
    new Intl.NumberFormat('es-MX', { style: 'currency', currency: payment.currency }).format(
      Number(value),
    );
  try {
    brand(doc, 50, 42);
    block(doc, 'COMPROBANTE DE PAGO', 50, 131, 510, 42, { size: 25, bold: true });
    block(doc, 'Pago confirmado', 50, 179, 510, 24, { size: 12, color: '#05758C', bold: true });
    block(doc, payment.course_title_snapshot, 50, 220, 512, 66, {
      size: 21,
      minSize: 13,
      bold: true,
    });
    block(doc, 'ALUMNO', 50, 300, 512, 18, { size: 8, bold: true, color: colors.muted });
    block(doc, payment.student_name, 50, 321, 512, 62, { size: 14, minSize: 10 });
    const method =
      {
        card: 'Tarjeta',
        store: 'Efectivo Paynet',
        bank_account: 'Transferencia SPEI',
        alipay: 'Alipay',
      }[payment.payment_method] || 'Pago';
    block(doc, 'FECHA DE CONFIRMACIÓN', 50, 397, 250, 18, {
      size: 8,
      bold: true,
      color: colors.muted,
    });
    block(doc, date(payment.paid_at, true), 50, 418, 250, 22, { size: 11 });
    block(doc, 'MÉTODO', 330, 397, 232, 18, { size: 8, bold: true, color: colors.muted });
    block(
      doc,
      method + (payment.installments > 1 ? ` · ${payment.installments} MSI` : ''),
      330,
      418,
      232,
      32,
      { size: 11 },
    );
    doc.roundedRect(50, 466, 512, 84, 16).fill(colors.pale);
    block(doc, 'IMPORTE DE LA INSCRIPCIÓN', 68, 481, 470, 18, {
      size: 8,
      bold: true,
      color: colors.muted,
    });
    block(doc, `${money(payment.amount)} ${payment.currency}`, 68, 505, 470, 38, {
      size: 27,
      minSize: 16,
      bold: true,
    });
    let y = 577;
    const flow = (value, bold = false) => {
      for (const text of lines(doc, value, 512, 9, bold)) {
        if (y + 15 > 712) {
          doc.addPage();
          brand(doc, 50, 34);
          y = 124;
        }
        line(doc, text, 50, y, 9, bold, colors.muted);
        y += 15;
      }
      y += 5;
    };
    flow(`Referencia: ${payment.order_id}`);
    flow(`Cargo de Openpay: ${payment.provider_id}`);
    flow(
      `Reserva: #${payment.reservation_id} · Horario: ${date(payment.starts_at, true)} (Ciudad de México)`,
    );
    if (payment.card_last4) flow(`Tarjeta: ${payment.card_brand} ···· ${payment.card_last4}`);
    if (payment.payment_reference) flow(`Referencia de pago: ${payment.payment_reference}`);
    if (payment.points_used != null)
      flow(
        `Puntos aplicados: ${payment.points_used}, equivalentes a ${money(payment.points_paid_amount)} MXN.`,
      );
    if (payment.points_caption) flow(payment.points_caption);
    const range = doc.bufferedPageRange();
    for (let index = 0; index < range.count; index++) {
      doc.switchToPage(index);
      doc.moveTo(50, 737).lineTo(562, 737).stroke(colors.line);
      block(
        doc,
        environment === 'production'
          ? 'English in Five Minutes · Comprobante interno de pago.'
          : 'Operación de prueba · Openpay sandbox · Comprobante interno.',
        50,
        749,
        465,
        18,
        { size: 7, color: colors.muted },
      );
      block(doc, `${index + 1} / ${range.count}`, 520, 749, 42, 18, {
        size: 7,
        color: colors.muted,
        align: 'center',
      });
    }
    doc.end();
    return await output;
  } catch (error) {
    doc.destroy();
    throw error;
  }
}
