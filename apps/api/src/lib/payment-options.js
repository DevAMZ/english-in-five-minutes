import { fail } from './errors.js';

export const installmentTerms = [3, 6, 9, 12, 18];
export function paymentOptions(env = process.env) {
  const plans = (env.OPENPAY_INSTALLMENTS || '').split(',').filter(Boolean).map(Number);
  if (plans.some((value) => !installmentTerms.includes(value)))
    throw new Error('OPENPAY_INSTALLMENTS solo admite 3,6,9,12,18.');
  let minimums;
  try {
    minimums = JSON.parse(env.OPENPAY_INSTALLMENT_MINIMUMS || '{}');
  } catch {
    throw new Error('OPENPAY_INSTALLMENT_MINIMUMS debe ser un objeto JSON.');
  }
  if (
    !minimums ||
    Array.isArray(minimums) ||
    typeof minimums !== 'object' ||
    Object.entries(minimums).some(
      ([term, amount]) =>
        !installmentTerms.includes(Number(term)) ||
        String(Number(term)) !== term ||
        !/^\d{1,8}(\.\d{1,2})?$/.test(String(amount)),
    )
  )
    throw new Error('Revisa los plazos y montos de OPENPAY_INSTALLMENT_MINIMUMS.');
  return {
    installments: [...new Set(plans)].sort((a, b) => a - b),
    minimums,
    alipay: env.OPENPAY_ALIPAY_ENABLED === 'true',
  };
}
export function cardOptions(token, amount, options) {
  const card = token?.card;
  const brand = String(card?.brand || '')
    .toLowerCase()
    .replace(/[_-]/g, ' ');
  if (!card || !['visa', 'mastercard', 'american express', 'carnet'].includes(brand))
    throw fail('Openpay no identificó una tarjeta compatible.', 422, 'CARD_NOT_SUPPORTED');
  const type = ['credit', 'debit'].includes(card.type) ? card.type : 'unknown';
  return {
    brand,
    type,
    last4: String(card.card_number || '').match(/(\d{4})$/)?.[1] || null,
    installments:
      type === 'credit'
        ? options.installments.filter(
            (term) => Number(amount) >= Number(options.minimums[term] || 0),
          )
        : [],
    points: card.points_card === true,
  };
}
export function requireCardPlan(card, payments, points) {
  if (payments > 1 && (!card.installments.includes(payments) || points !== 'NONE'))
    throw fail(
      'El plazo no está disponible para esta tarjeta, importe o forma de pago.',
      422,
      'INSTALLMENTS_UNAVAILABLE',
    );
  if (points !== 'NONE' && !card.points)
    throw fail('Esta tarjeta no admite el pago con puntos.', 422, 'POINTS_UNAVAILABLE');
  if (points === 'ONLY_POINTS' && !card.points_full_payment)
    throw fail(
      'Los puntos disponibles no cubren el importe total. Elige puntos y pesos.',
      422,
      'POINTS_INSUFFICIENT',
    );
}
