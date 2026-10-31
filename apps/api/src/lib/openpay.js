import { isIP } from 'node:net';
import { fail } from './errors.js';

export class OpenpayError extends Error {
  constructor(code, definitive = false) {
    super('No se pudo completar la comunicación con Openpay.');
    this.providerCode = code;
    this.definitive = definitive;
  }
}

export function sandboxReady(settings) {
  return (
    settings.sandbox === true &&
    /^[a-z0-9]{10,45}$/.test(settings.merchantId) &&
    /^pk_[a-f0-9]+$/.test(settings.publicKey) &&
    /^sk_[a-f0-9]+$/.test(settings.privateKey)
  );
}

export function actionUrl(value) {
  if (typeof value !== 'string' || value.length > 1000) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      url.hostname === 'sandbox-api.openpay.mx' &&
      !url.username &&
      !url.password &&
      !url.port
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export const declineMessage = (reason) =>
  ({
    openpay_3001: 'La tarjeta fue rechazada. Prueba con otra tarjeta.',
    openpay_3002: 'La tarjeta está vencida. Prueba con otra tarjeta.',
    openpay_3003: 'La tarjeta no tiene fondos suficientes.',
    provider_declined:
      'Openpay rechazó o canceló este intento. Puedes intentar nuevamente mientras tu apartado siga vigente.',
  })[reason] || 'Openpay no aceptó este intento. Revisa los datos o utiliza otra tarjeta.';

export function createOpenpayClient(settings, fetcher = fetch) {
  function ready() {
    if (!sandboxReady(settings))
      throw fail(
        'Configura las llaves de Openpay sandbox para habilitar los pagos de prueba.',
        503,
        'OPENPAY_NOT_CONFIGURED',
      );
  }
  async function request(resource, { body, ip } = {}) {
    ready();
    const address = ip?.replace(/^::ffff:/, '');
    try {
      const response = await fetcher(
        `https://sandbox-api.openpay.mx/v1/${settings.merchantId}${resource}`,
        {
          method: body ? 'POST' : 'GET',
          headers: {
            Authorization: `Basic ${Buffer.from(`${settings.privateKey}:`).toString('base64')}`,
            'Content-Type': 'application/json',
            ...(isIP(address || '') ? { 'X-Forwarded-For': address } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
          signal: AbortSignal.timeout(9000),
          redirect: 'error',
        },
      );
      const data = await response.json();
      if (!response.ok) {
        const code = Number(data.error_code);
        // Solo rechazos explícitos. Un duplicado, timeout, 5xx o fallo de autenticación se concilia.
        const definitive =
          response.status >= 400 &&
          response.status < 500 &&
          [
            1001, 1003, 2004, 2005, 2006, 2009, 3001, 3002, 3003, 3004, 3005, 3006, 3008, 3009,
            3010, 3011, 3012,
          ].includes(code);
        throw new OpenpayError(
          Number.isInteger(code) ? `openpay_${code}` : 'provider_error',
          definitive,
        );
      }
      return data;
    } catch (error) {
      if (error instanceof OpenpayError) throw error;
      throw new OpenpayError('connection_uncertain');
    }
  }
  return {
    ready,
    createCharge: (body, ip) => request('/charges', { body, ip }),
    refundCharge: (id, amount, reason) => {
      if (
        !/^[a-zA-Z0-9]{1,45}$/.test(id) ||
        !/^\d{1,8}(\.\d{1,2})?$/.test(String(amount)) ||
        Number(amount) <= 0
      )
        throw new OpenpayError('invalid_refund_request');
      return request(`/charges/${id}/refund`, {
        body: { amount: Number(amount), description: reason },
      });
    },
    getCharge: (id) => {
      if (!/^[a-zA-Z0-9]{1,45}$/.test(id)) throw new OpenpayError('invalid_provider_id');
      return request(`/charges/${id}`);
    },
    async findCharge(order) {
      if (!/^eifm_[a-f0-9]{32}$/.test(order)) throw new OpenpayError('invalid_order_id');
      const data = await request(`/charges?order_id=${encodeURIComponent(order)}&limit=2`);
      if (!Array.isArray(data)) throw new OpenpayError('invalid_provider_response');
      const matches = data.filter((charge) => charge.order_id === order);
      if (matches.length > 1) throw new OpenpayError('multiple_provider_charges');
      return matches[0] || null;
    },
  };
}

// Nunca persiste el JSON completo, el PAN, la fecha de tarjeta ni el CVV.
export function verifiedCharge(charge, expectedOrder) {
  if (
    !charge ||
    charge.order_id !== expectedOrder ||
    charge.transaction_type !== 'charge' ||
    charge.operation_type !== 'in' ||
    charge.method !== 'card' ||
    !/^[a-zA-Z0-9]{1,45}$/.test(charge.id || '') ||
    !/^[a-z_]{1,40}$/.test(charge.status || '') ||
    !/^[A-Z]{3}$/.test(charge.currency || '') ||
    !/^\d{1,8}(\.\d{1,2})?$/.test(String(charge.amount))
  ) {
    throw new OpenpayError('invalid_provider_response');
  }
  const last4 = String(charge.card?.card_number || '').match(/(\d{4})$/)?.[1] || null;
  const brand = /^[a-zA-Z0-9 -]{1,30}$/.test(charge.card?.brand || '') ? charge.card.brand : null;
  return [
    expectedOrder,
    charge.id,
    String(charge.amount),
    charge.currency,
    charge.status,
    actionUrl(charge.payment_method?.url),
    last4,
    brand,
  ];
}

export function verifiedRefund(charge, expectedOrder) {
  verifiedCharge(charge, expectedOrder);
  if (!charge.refund) return null;
  const refund = charge.refund;
  const cents = (value) => Math.round(Number(value) * 100);
  if (
    !/^[a-zA-Z0-9]{1,45}$/.test(refund.id || '') ||
    refund.method !== 'card' ||
    refund.operation_type !== 'out' ||
    refund.transaction_type !== 'refund' ||
    !['completed', 'in_progress', 'failed', 'cancelled'].includes(refund.status) ||
    !/^\d{1,8}(\.\d{1,2})?$/.test(String(refund.amount)) ||
    Number(refund.amount) <= 0 ||
    refund.currency !== charge.currency ||
    cents(refund.amount) !== cents(charge.amount)
  )
    throw new OpenpayError('refund_not_total_or_invalid');
  return {
    id: refund.id,
    amount: String(refund.amount),
    currency: refund.currency,
    status: refund.status,
  };
}
