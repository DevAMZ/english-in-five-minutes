import { useRef, useState } from 'react';
import {
  Button,
  Modal,
  Notice,
  Pagination,
  ResourceState,
  Radio,
  Field,
  Checkbox,
  Form,
} from '../../components/ui';
import { useResource } from '../../hooks/useResource';
import { api } from '../../services/api';
import { scheduleDate } from '../booking/shared';
const money = (amount, code) =>
  new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: code || 'MXN',
  }).format(Number(amount));
export default function ReviewResolution({ payment, user, onResolved }) {
  const [mode, setMode] = useState(''),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(null);
  const locked = useRef(false);
  const resource = useResource(
    mode === 'reassign'
      ? `/admin/payments/${payment.order_id}/schedules?page=${page}&limit=5`
      : null,
  );
  const admin = ['admin', 'superadmin'].includes(user.role);
  async function submit(event) {
    event.preventDefault();
    if (locked.current) return;
    if (mode === 'reassign' && !selected) {
      setError(new Error('Selecciona el nuevo horario.'));
      return;
    }
    const reason = new FormData(event.currentTarget).get('reason').trim();
    const evidence = new FormData(event.currentTarget).get('evidence')?.trim();
    if (!reason) {
      setError(new Error('Escribe el motivo de la resolución.'));
      return;
    }
    if (mode === 'external-refund' && (!evidence || evidence.length < 3)) {
      setError(new Error('Escribe el folio o la referencia del comprobante de devolución.'));
      return;
    }
    locked.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await api(`/admin/payments/${payment.order_id}/${mode}`, {
        method: 'POST',
        body: {
          reason,
          ...(mode === 'reassign'
            ? {
                scheduleId: selected.id,
              }
            : {
                confirm: true,
              }),
          ...(mode === 'external-refund'
            ? {
                evidence,
              }
            : {}),
        },
      });
      onResolved(result);
      setMode('');
      setSelected(null);
    } catch (error) {
      setError(error);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function open(value) {
    setMode(value);
    setError(null);
    setSelected(null);
    setPage(1);
  }
  return (
    <>
      {payment.resolution_id ? (
        <section className="resolution-history">
          <h3>
            {payment.resolution_kind === 'reassign'
              ? 'Horario reasignado'
              : payment.resolution_status === 'completed'
                ? 'Reembolso confirmado'
                : 'Reembolso en verificación'}
          </h3>
          <dl className="payment-facts">
            {payment.resolution_kind === 'external_refund' && (
              <div>
                <dt>Referencia de devolución externa</dt>
                <dd>{payment.evidence_reference}</dd>
              </div>
            )}
            <div>
              <dt>Responsable</dt>
              <dd>{payment.resolution_actor}</dd>
            </div>
            <div>
              <dt>Motivo</dt>
              <dd className="resolution-reason">{payment.resolution_reason}</dd>
            </div>
            <div>
              <dt>Fecha de solicitud</dt>
              <dd>{scheduleDate(payment.resolution_created_at)}</dd>
            </div>
            {payment.resolution_kind === 'reassign' && (
              <>
                <div>
                  <dt>Reserva confirmada</dt>
                  <dd>#{payment.target_reservation_id}</dd>
                </div>
                <div>
                  <dt>Horario original</dt>
                  <dd>{scheduleDate(payment.original_starts_at)}</dd>
                </div>
              </>
            )}
            {payment.resolution_kind === 'refund' && (
              <div>
                <dt>Importe total de la devolución</dt>
                <dd>
                  {money(payment.resolution_amount, payment.resolution_currency)}{' '}
                  {payment.resolution_currency}
                </dd>
              </div>
            )}
            {payment.provider_refund_id && (
              <div>
                <dt>Devolución de Openpay</dt>
                <dd>{payment.provider_refund_id}</dd>
              </div>
            )}
            {payment.resolution_completed_at && (
              <div>
                <dt>Fecha de resolución</dt>
                <dd>{scheduleDate(payment.resolution_completed_at)}</dd>
              </div>
            )}
          </dl>
          {payment.resolution_status === 'processing' && (
            <Notice>
              La solicitud ya está registrada. Usa «Consultar estado» para verificar el resultado
              con Openpay. Si sigue pendiente, conserva la referencia y solicita seguimiento; no se
              enviará otra devolución automáticamente.
            </Notice>
          )}
        </section>
      ) : payment.status === 'review' && admin ? (
        <section className="resolution-history no-print">
          <h3>Resolver esta revisión</h3>
          <p>
            Elige otro horario del mismo curso o resuelve la devolución total en sandbox. Cada pago
            admite una resolución y conserva el historial original.
          </p>
          <div className="payment-actions">
            <Button variant="secondary" onClick={() => open('reassign')}>
              Reasignar horario
            </Button>
            {user.role === 'superadmin' &&
              (payment.payment_method && payment.payment_method !== 'card' ? (
                <Button onClick={() => open('external-refund')}>
                  Registrar devolución externa
                </Button>
              ) : (
                <Button onClick={() => open('refund')}>Reembolsar en sandbox</Button>
              ))}
          </div>
        </section>
      ) : null}
      {mode && (
        <Modal
          title={
            mode === 'reassign'
              ? 'Reasignar la inscripción'
              : mode === 'external-refund'
                ? 'Registrar devolución externa confirmada'
                : 'Confirmar reembolso total en sandbox'
          }
          onClose={() => {
            if (!locked.current) setMode('');
          }}
        >
          <Form className="resolution-form" onSubmit={submit}>
            {error && <Notice>{error.message}</Notice>}
            {mode === 'reassign' ? (
              <>
                <p>
                  Selecciona otro horario del curso. Se conserva el precio pagado y se vuelve a
                  comprobar el cupo al confirmar.
                </p>
                <ResourceState {...resource} retry={resource.reload} />
                {resource.data?.data.length === 0 && (
                  <Notice>
                    No hay otros horarios disponibles para este curso. Puedes crear uno desde
                    Horarios y cupos.
                  </Notice>
                )}
                <fieldset className="resolution-options" disabled={busy}>
                  <legend>Horarios disponibles · Ciudad de México</legend>
                  {resource.data?.data.map((schedule) => (
                    <label key={schedule.id} className="resolution-option">
                      <Radio
                        type="radio"
                        name="schedule"
                        checked={selected?.id === schedule.id}
                        onChange={() => setSelected(schedule)}
                      />
                      <span>
                        <strong>{scheduleDate(schedule.starts_at)}</strong>
                        <small>
                          Hasta {scheduleDate(schedule.ends_at)} · {schedule.available} lugares
                          disponibles · Horario #{schedule.id}
                        </small>
                      </span>
                    </label>
                  ))}
                </fieldset>
                {resource.data?.total > 0 && <Pagination {...resource.data} onPage={setPage} />}
                {selected && (
                  <p className="muted">
                    Seleccionado: {scheduleDate(selected.starts_at)} · Horario #{selected.id}
                  </p>
                )}
              </>
            ) : (
              <>
                <Notice>
                  {mode === 'external-refund'
                    ? 'Esta acción registra una devolución realizada por fuera de Openpay. Confirma que ya fue completada por el importe total verificado y conserva su comprobante.'
                    : 'Esta acción solicita una devolución total en Openpay sandbox. El servidor verifica el importe del cargo antes de enviarla.'}
                </Notice>
                <p>
                  <strong>{payment.course_title_snapshot}</strong> · Reserva #
                  {payment.reservation_id}
                </p>
                {payment.provider_amount && (
                  <p>
                    Importe verificado:{' '}
                    <strong>
                      {money(payment.provider_amount, payment.provider_currency)}{' '}
                      {payment.provider_currency}
                    </strong>
                  </p>
                )}
              </>
            )}
            <Field
              id="resolution-reason"
              name="reason"
              rows={3}
              maxLength={250}
              required
              disabled={busy}
              placeholder="Explica por qué se reasigna el horario o se devuelve el pago."
              label="Motivo de la resolución"
              multiline
            />
            <div className="modal-actions">
              {mode === 'external-refund' && (
                <div className="external-refund-evidence">
                  <Field
                    name="evidence"
                    minLength={3}
                    maxLength={120}
                    required
                    disabled={busy}
                    label="Folio o referencia del comprobante de devolución"
                    hint="Conserva el comprobante que acredita la devolución total."
                  />
                  <label>
                    <Checkbox type="checkbox" required disabled={busy} /> Confirmo que la devolución
                    total ya se completó por fuera de Openpay.
                  </label>
                </div>
              )}
              <Button type="button" variant="secondary" disabled={busy} onClick={() => setMode('')}>
                Volver
              </Button>
              <Button type="submit" loading={busy} disabled={mode === 'reassign' && !selected}>
                {mode === 'reassign'
                  ? 'Confirmar reasignación'
                  : mode === 'external-refund'
                    ? 'Registrar devolución confirmada'
                    : 'Sí, devolver el importe total'}
              </Button>
            </div>
          </Form>
        </Modal>
      )}
    </>
  );
}
