import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { call, first, paginated } from '../repositories/procedures.js';
import { requireRole, hash } from '../lib/security.js';
import { fail } from '../lib/errors.js';
import { cardOptions, requireCardPlan } from '../lib/payment-options.js';
import {
  createOpenpayClient,
  sandboxReady,
  verifiedCharge,
  verifiedRefund,
  OpenpayError,
  declineMessage,
  paymentInstructions,
  verifiedPoints,
} from '../lib/openpay.js';
import { validate } from '../validators/index.js';
import {
  checkoutSchema,
  paymentSchema,
  orderSchema,
  myPaymentsSchema,
  adminPaymentsSchema,
  webhookSchema,
  reassignSchema,
  refundSchema,
  resolutionSchedulesSchema,
  cardOptionsSchema,
  externalRefundSchema,
} from '../validators/payments.js';

const reviewMessages = {
  no_capacity:
    'El pago fue recibido, pero ya no hay cupo. Tu caso está en revisión administrativa.',
  another_reservation: 'El pago necesita revisión porque tienes otra reserva para este horario.',
  another_payment: 'Hay otro intento asociado a esta reserva. Administración revisará los cargos.',
  amount_mismatch: 'El importe o la moneda requieren una revisión administrativa.',
  reservation_cancelled:
    'El pago llegó después de cancelar el apartado. Administración revisará tu caso.',
  schedule_changed: 'El horario cambió antes de recibir el pago. Administración revisará tu caso.',
  schedule_started:
    'El pago llegó después del inicio del horario. Administración revisará tu caso.',
};
function paymentResult(payment) {
  const messages = {
    processing:
      'Estamos verificando el resultado con Openpay. Consulta el estado antes de intentar otro pago.',
    pending:
      payment.payment_method === 'store'
        ? 'Tu referencia Paynet está lista. Tu inscripción se confirmará cuando Openpay notifique el pago y haya cupo.'
        : payment.payment_method === 'bank_account'
          ? 'Realiza la transferencia con estos datos. Generar la referencia no confirma tu inscripción.'
          : payment.action_url
            ? 'Continúa en Openpay para terminar el pago.'
            : 'Openpay está procesando el pago. Actualiza el estado en unos momentos.',
    paid:
      payment.resolution_kind === 'reassign'
        ? 'La revisión quedó resuelta. Tu inscripción está confirmada en el nuevo horario.'
        : 'Pago confirmado. Tu inscripción está lista.',
    failed:
      payment.payment_method && payment.payment_method !== 'card'
        ? 'Este intento fue rechazado, cancelado o venció. Puedes elegir otro método mientras tu apartado siga vigente.'
        : declineMessage(payment.reason),
    review: reviewMessages[payment.reason] || 'Este pago necesita una revisión administrativa.',
    refunded:
      payment.resolution_kind === 'external_refund'
        ? 'Administración registró la devolución externa con su referencia de confirmación.'
        : 'Openpay confirmó la devolución total en sandbox. Esta revisión quedó resuelta.',
  };
  return {
    payment,
    message:
      payment.resolution_kind === 'refund' && payment.resolution_status === 'processing'
        ? 'La devolución está registrada y pendiente de confirmación. Consulta su estado; no vuelvas a enviar otro reembolso.'
        : messages[payment.status],
  };
}

export default {
  name: 'payments',
  dependencies: ['db'],
  actions: {
    configuration: {
      handler() {
        const enabled = sandboxReady(config.openpay);
        return {
          enabled,
          sandbox: true,
          merchantId: enabled ? config.openpay.merchantId : null,
          publicKey: enabled ? config.openpay.publicKey : null,
          methods: enabled
            ? ['card', 'store', 'bank_account', ...(config.openpay.alipay ? ['alipay'] : [])]
            : [],
        };
      },
    },
    checkout: {
      async handler(ctx) {
        const user = requireRole(ctx);
        const { id } = validate(checkoutSchema, ctx.params);
        return { reservation: first(await call(ctx, 'sp_payment_checkout', [user.id, id])) };
      },
    },
    cardOptions: {
      async handler(ctx) {
        const user = requireRole(ctx);
        const { reservationId, tokenId } = validate(cardOptionsSchema, ctx.params);
        const reservation = first(await call(ctx, 'sp_payment_checkout', [user.id, reservationId]));
        if (reservation.status !== 'held' || reservation.order_id)
          throw fail(
            'El apartado ya no permite preparar otra tarjeta.',
            409,
            'PAYMENT_RESERVATION_EXPIRED',
          );
        await this.limit(ctx, user.id);
        try {
          return {
            card: await this.cardOptions(tokenId, reservation.price_snapshot),
          };
        } catch (error) {
          if (!(error instanceof OpenpayError)) throw error;
          throw fail(
            'No se pudieron verificar las opciones de esta tarjeta. Inténtalo de nuevo.',
            422,
            'CARD_OPTIONS_UNAVAILABLE',
          );
        }
      },
    },
    pay: {
      timeout: 30000,
      async handler(ctx) {
        const user = requireRole(ctx);
        const data = validate(paymentSchema, ctx.params);
        this.provider.ready();
        await this.limit(ctx, user.id);
        if (data.method === 'alipay' && !config.openpay.alipay)
          throw fail(
            'Alipay no está habilitado para este comercio.',
            422,
            'PAYMENT_METHOD_UNAVAILABLE',
          );
        if (data.method === 'card' && (data.installments > 1 || data.points !== 'NONE')) {
          const reservation = first(
            await call(ctx, 'sp_payment_checkout', [user.id, data.reservationId]),
          );
          if (!reservation.order_id) {
            const card = await this.cardOptions(data.tokenId, reservation.price_snapshot);
            requireCardPlan(card, data.installments, data.points);
          }
        }
        const order = first(
          await call(ctx, 'sp_payment_method_begin', [
            user.id,
            data.reservationId,
            `eifm_${randomBytes(16).toString('hex')}`,
            data.method,
            data.installments,
            data.points,
          ]),
        );
        if (order.created) {
          try {
            const charge = await this.provider.createCharge(
              {
                method: order.payment_method,
                amount: Number(order.amount),
                currency: 'MXN',
                description: `Inscripción: ${order.course_title_snapshot}`,
                order_id: order.order_id,
                customer: {
                  name: order.first_name,
                  last_name: order.last_name,
                  email: order.email,
                  ...(order.phone ? { phone_number: order.phone } : {}),
                },
                ...(order.payment_method === 'card'
                  ? {
                      source_id: data.tokenId,
                      device_session_id: data.deviceSessionId,
                      capture: true,
                      use_3d_secure: true,
                      redirect_url: `${config.appUrl}/pagos/${order.order_id}`,
                      ...(order.installments > 1
                        ? { payment_plan: { payments: order.installments } }
                        : {}),
                      ...(order.points_mode !== 'NONE'
                        ? { use_card_points: order.points_mode }
                        : {}),
                    }
                  : {
                      due_date: order.reference_expires_at.replace(' ', 'T') + 'Z',
                      ...(order.payment_method === 'alipay'
                        ? { redirect_url: `${config.appUrl}/pagos/${order.order_id}` }
                        : {}),
                    }),
              },
              ctx.meta.ip,
            );
            await this.observe(ctx, charge, order.order_id);
          } catch (error) {
            if (!(error instanceof OpenpayError)) throw error;
            await call(ctx, 'sp_payment_note', [
              order.order_id,
              error.providerCode,
              error.definitive,
            ]);
            // El POST nunca se repite después de un resultado incierto, ni tras reiniciar el API.
            if (!error.definitive) {
              try {
                await this.reconcile(ctx, order.order_id);
              } catch {
                /* Sigue pendiente de conciliación. */
              }
            }
          }
        }
        const payment = first(await call(ctx, 'sp_payment_get', [user.id, order.order_id]));
        ctx.meta.$statusCode = order.created ? 201 : 200;
        return paymentResult(payment);
      },
    },
    get: {
      async handler(ctx) {
        const user = requireRole(ctx);
        const { orderId } = validate(orderSchema, ctx.params);
        return paymentResult(first(await call(ctx, 'sp_payment_get', [user.id, orderId])));
      },
    },
    refresh: {
      timeout: 30000,
      async handler(ctx) {
        const user = requireRole(ctx);
        const { orderId } = validate(orderSchema, ctx.params);
        await call(ctx, 'sp_payment_get', [user.id, orderId]);
        await this.limit(ctx, user.id);
        try {
          await this.reconcile(ctx, orderId);
        } catch (error) {
          if (!(error instanceof OpenpayError)) throw error;
          throw fail(
            'Openpay no respondió a la consulta. Conservamos tu intento; puedes consultar nuevamente.',
            503,
            'OPENPAY_UNAVAILABLE',
          );
        }
        return paymentResult(first(await call(ctx, 'sp_payment_get', [user.id, orderId])));
      },
    },
    mine: {
      async handler(ctx) {
        const user = requireRole(ctx);
        const { page, limit } = validate(myPaymentsSchema, ctx.params);
        return paginated(await call(ctx, 'sp_payments_mine', [user.id, page, limit]), page, limit);
      },
    },
    adminList: {
      async handler(ctx) {
        const user = requireRole(ctx, ['admin', 'superadmin']);
        const { status, search, page, limit } = validate(adminPaymentsSchema, ctx.params);
        return paginated(
          await call(ctx, 'sp_payments_admin', [user.id, status, search, page, limit]),
          page,
          limit,
        );
      },
    },
    resolutionSchedules: {
      async handler(ctx) {
        const actor = requireRole(ctx, ['admin', 'superadmin']);
        const { orderId, page, limit } = validate(resolutionSchedulesSchema, ctx.params);
        return paginated(
          await call(ctx, 'sp_resolution_schedules', [actor.id, orderId, page, limit]),
          page,
          limit,
        );
      },
    },
    reassign: {
      timeout: 30000,
      async handler(ctx) {
        const actor = requireRole(ctx, ['admin', 'superadmin']);
        const { orderId, scheduleId, reason } = validate(reassignSchema, ctx.params);
        const payment = first(await call(ctx, 'sp_payment_get', [actor.id, orderId]));
        if (!payment.resolution_id) await this.verifyForResolution(ctx, payment);
        try {
          return paymentResult(
            first(await call(ctx, 'sp_payment_reassign', [actor.id, orderId, scheduleId, reason])),
          );
        } catch (error) {
          // Aquí UNAUTHORIZED corresponde al alumno de destino; la sesión del administrador sigue vigente.
          if (error.type === 'UNAUTHORIZED')
            throw fail(
              'La cuenta del alumno está inactiva. Revisa su acceso antes de reasignar.',
              409,
              'STUDENT_INACTIVE',
            );
          throw error;
        }
      },
    },
    refund: {
      timeout: 30000,
      async handler(ctx) {
        const actor = requireRole(ctx, ['superadmin']);
        const { orderId, reason } = validate(refundSchema, ctx.params);
        this.provider.ready();
        const payment = first(await call(ctx, 'sp_payment_get', [actor.id, orderId]));
        if (payment.payment_method && payment.payment_method !== 'card')
          throw fail(
            'Este pago requiere registrar una devolución externa confirmada.',
            409,
            'CARD_REFUND_ONLY',
          );
        let verified;
        if (!payment.resolution_id) verified = await this.verifyForResolution(ctx, payment);
        const operation = first(await call(ctx, 'sp_refund_begin', [actor.id, orderId, reason]));
        if (operation.created) {
          try {
            // Se confirma el intento en MySQL antes del único POST al proveedor.
            const charge = operation.provider_has_refund
              ? verified
              : await this.provider.refundCharge(
                  operation.provider_id,
                  operation.resolution_amount,
                  reason,
                );
            await this.observe(ctx, charge, orderId);
            if (operation.provider_has_refund && !verified?.refund)
              await call(ctx, 'sp_refund_note', [orderId, 'refund_evidence_missing']);
          } catch (error) {
            if (!(error instanceof OpenpayError)) throw error;
            await call(ctx, 'sp_refund_note', [orderId, error.providerCode]);
            try {
              await this.reconcile(ctx, orderId);
            } catch {
              /* Nunca repetir el POST incierto. */
            }
          }
        }
        return paymentResult(first(await call(ctx, 'sp_payment_get', [actor.id, orderId])));
      },
    },
    externalRefund: {
      timeout: 30000,
      async handler(ctx) {
        const actor = requireRole(ctx, ['superadmin']);
        const data = validate(externalRefundSchema, ctx.params);
        const payment = first(await call(ctx, 'sp_payment_get', [actor.id, data.orderId]));
        if (payment.payment_method === 'card')
          throw fail(
            'Utiliza el reembolso de Openpay para cargos con tarjeta.',
            409,
            'EXTERNAL_REFUND_METHOD',
          );
        if (!payment.resolution_id) await this.verifyForResolution(ctx, payment);
        return paymentResult(
          first(
            await call(ctx, 'sp_external_refund_complete', [
              actor.id,
              data.orderId,
              data.reason,
              data.evidence,
            ]),
          ),
        );
      },
    },
    webhook: {
      timeout: 30000,
      async handler(ctx) {
        this.authorizeWebhook(ctx.meta.authorization);
        // Una comprobación autenticada de conectividad nunca modifica pagos ni códigos.
        if (
          ctx.meta.webhookMethod === 'GET' ||
          (ctx.params && !Array.isArray(ctx.params) && Object.keys(ctx.params).length === 0)
        )
          return { received: true };
        const payload =
          ctx.params.type == null &&
          typeof ctx.params.verification_code === 'string' &&
          ctx.params.transaction == null
            ? { ...ctx.params, type: 'verification' }
            : ctx.params;
        let event;
        try {
          event = validate(webhookSchema, payload);
        } catch (error) {
          const allowed = [
            'type',
            'event_date',
            'transaction',
            'transaction.id',
            'verification_code',
          ];
          const fields = Object.keys(error.data?.fields || {}).filter((field) =>
            allowed.includes(field),
          );
          this.logger.warn('Openpay: formato de notificación rechazado.', { fields });
          throw error;
        }
        if (event.type === 'verification') {
          if (!event.verification_code) throw fail('Falta el código de verificación.', 422);
          await call(ctx, 'sp_openpay_verification_save', [event.verification_code]);
        } else if (
          (event.type.startsWith('charge.') || event.type === 'spei.received') &&
          event.transaction
        ) {
          // No se confía en el estado, importe ni orden del cuerpo del webhook.
          const charge = await this.provider.getCharge(event.transaction.id);
          const order = first(await call(ctx, 'sp_payment_lookup', [charge.order_id || '']));
          if (order) await this.observe(ctx, charge, order.order_id);
        }
        return { received: true };
      },
    },
    webhookVerification: {
      async handler(ctx) {
        const user = requireRole(ctx, ['superadmin']);
        return { verification: first(await call(ctx, 'sp_openpay_verification_get', [user.id])) };
      },
    },
  },
  methods: {
    async cardOptions(tokenId, amount) {
      const card = cardOptions(await this.provider.getToken(tokenId), amount, config.openpay);
      if (typeof this.provider.getTokenPoints === 'function') {
        card.points = false;
        try {
          const result = await this.provider.getTokenPoints(tokenId);
          const values = Array.isArray(result) ? result : [result];
          const balance = values.find(
            (value) =>
              value &&
              /^\d{1,8}(\.\d{1,2})?$/.test(String(value.remaining_mxn)) &&
              Number(value.remaining_mxn) > 0,
          );
          if (balance) {
            card.points = true;
            card.points_balance = Number(balance.remaining_mxn);
            card.points_full_payment = card.points_balance >= Number(amount);
          }
        } catch (error) {
          if (!(error instanceof OpenpayError)) throw error;
        }
      }
      return card;
    },
    async observe(ctx, charge, orderId) {
      const order = first(await call(ctx, 'sp_payment_lookup', [orderId]));
      if (!order) return;
      const method = order.payment_method || 'card';
      const values = verifiedCharge(charge, orderId, method);
      const instructions = method === 'card' ? null : paymentInstructions(charge);
      const points = method === 'card' ? verifiedPoints(charge, order.points_mode || 'NONE') : null;
      if (
        method === 'card' &&
        order.installments > 1 &&
        Number(charge.payment_plan?.payments) !== order.installments
      )
        throw new OpenpayError('provider_plan_mismatch');
      // Una devolución adjunta nunca puede confirmar una inscripción nueva.
      if (charge.refund || charge.status === 'refunded') values[4] = 'refunded';
      await call(ctx, 'sp_payment_apply', values);
      if (points)
        await call(ctx, 'sp_payment_points', [
          orderId,
          charge.id,
          points.used,
          points.amount,
          points.caption,
        ]);
      if (method !== 'card') {
        const details = instructions;
        await call(ctx, 'sp_payment_instructions', [
          orderId,
          charge.id,
          method,
          details.reference,
          details.barcode,
          details.clabe,
          details.bank,
        ]);
      }
      const refund = method === 'card' ? verifiedRefund(charge, orderId) : null;
      await call(ctx, 'sp_payment_verify', [
        orderId,
        charge.id,
        String(charge.amount),
        charge.currency,
        charge.status,
        Boolean(charge.refund || charge.status === 'refunded'),
      ]);
      if (refund?.status === 'completed')
        await call(ctx, 'sp_refund_apply', [
          orderId,
          charge.id,
          refund.id,
          refund.amount,
          refund.currency,
        ]);
      else if (refund)
        await call(ctx, 'sp_refund_note', [orderId, `provider_refund_${refund.status}`]);
    },
    async verifyForResolution(ctx, payment) {
      this.provider.ready();
      if (payment.status !== 'review' || !payment.provider_id)
        throw fail(
          'Solo se pueden resolver cargos identificados que estén en revisión.',
          409,
          'PAYMENT_NOT_REVIEW',
        );
      try {
        const charge = await this.provider.getCharge(payment.provider_id);
        await this.observe(ctx, charge, payment.order_id);
        return charge;
      } catch (error) {
        if (!(error instanceof OpenpayError)) throw error;
        throw fail(
          'No se pudo verificar el cargo con Openpay. La resolución no se inició; puedes volver a consultar.',
          503,
          'OPENPAY_UNAVAILABLE',
        );
      }
    },
    async limit(ctx, userId) {
      const result = first(
        await call(ctx, 'sp_request_limit', [hash(`payments:${userId}`), 30, 60]),
      );
      if (!result.allowed)
        throw fail('Espera un momento antes de volver a consultar los pagos.', 429, 'RATE_LIMITED');
    },
    async reconcile(ctx, orderId) {
      const order = first(await call(ctx, 'sp_payment_lookup', [orderId]));
      if (!order || ['paid', 'refunded'].includes(order.status)) return;
      const charge = order.provider_id
        ? await this.provider.getCharge(order.provider_id)
        : await this.provider.findCharge(orderId);
      if (charge) await this.observe(ctx, charge, orderId);
    },
    authorizeWebhook(authorization) {
      const { webhookUser, webhookPassword } = config.openpay;
      if (!webhookUser || !webhookPassword)
        throw fail('El webhook no está configurado.', 503, 'WEBHOOK_DISABLED');
      const digest = (value) => createHash('sha256').update(value).digest();
      const expected = `Basic ${Buffer.from(`${webhookUser}:${webhookPassword}`).toString('base64')}`;
      if (
        typeof authorization !== 'string' ||
        !timingSafeEqual(digest(authorization), digest(expected))
      ) {
        throw fail('La autenticación del webhook no es válida.', 401, 'WEBHOOK_UNAUTHORIZED');
      }
    },
  },
  created() {
    this.provider = createOpenpayClient(config.openpay);
  },
};
