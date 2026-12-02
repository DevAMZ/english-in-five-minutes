import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, CreditCard, Printer, RefreshCw } from 'lucide-react';
import {
  Button,
  currency,
  Notice,
  Pagination,
  ResourceState,
  ActionLink,
  Field,
  SelectField,
  Form,
  TableCell,
  TableRow,
  TableHead,
  TableBody,
  Table,
} from '../../components/ui';
import { useResource } from '../../hooks/useResource';
import { api } from '../../services/api';
import { scheduleDate } from '../booking/shared';
import { useAuth } from '../auth/AuthContext';
import ReviewResolution from './ReviewResolution';
import PaymentInstructions, { paymentMethodLabel } from './PaymentInstructions';
import PaymentBrands from './PaymentBrands';
import { PdfActions } from '../documents/Documents';
export const paymentLabel = (status) =>
  ({
    processing: 'En verificación',
    pending: 'En proceso',
    paid: 'Pagado',
    failed: 'Rechazado',
    review: 'En revisión',
    refunded: 'Reembolsado',
  })[status] || status;
export function PaymentStatus({ status }) {
  return (
    <span
      className={`status status-${status === 'paid' ? 'published' : status === 'failed' ? 'inactive' : 'draft'}`}
    >
      {paymentLabel(status)}
    </span>
  );
}
export function PaymentPage({ receipt = false }) {
  const { orderId } = useParams(),
    { user } = useAuth();
  const resource = useResource(`/payments/${orderId}`),
    settings = useResource('/payments/config'),
    initial = useRef('');
  const [result, setResult] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null);
  const data = result || resource.data,
    payment = data?.payment;
  const canPrint = payment?.status === 'paid' && !payment?.provider_has_refund;
  async function refresh() {
    setBusy(true);
    setError(null);
    try {
      setResult(
        await api(`/payments/${orderId}/refresh`, {
          method: 'POST',
          body: {},
        }),
      );
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    setResult(null);
    initial.current = '';
  }, [orderId]);
  useEffect(() => {
    // Al volver de 3D Secure se consulta el servidor; ningún parámetro del retorno confirma el pago.
    if (
      resource.data?.payment &&
      ['processing', 'pending'].includes(resource.data.payment.status) &&
      initial.current !== orderId
    ) {
      initial.current = orderId;
      refresh();
    }
  }, [resource.data, orderId]);
  return (
    <section className={`container section-space payment-page ${receipt ? 'payment-receipt' : ''}`}>
      <div className="section-heading">
        <div>
          <span className="eyebrow">ENGLISH IN FIVE MINUTES</span>
          <h1>
            {receipt && canPrint
              ? 'Comprobante de pago.'
              : payment?.status === 'paid'
                ? 'Tu inscripción está lista.'
                : payment?.status === 'refunded'
                  ? 'Tu reembolso está confirmado.'
                  : payment?.resolution_kind === 'refund'
                    ? 'Tu devolución está en verificación.'
                    : 'Tu inscripción, más cerca.'}
          </h1>
          <p>Sandbox · Operación de prueba.</p>
        </div>
        {receipt && canPrint && (
          <PdfActions
            pdfPath={`/payments/${orderId}/receipt/pdf`}
            emailPath={`/payments/${orderId}/receipt/email`}
            filename={`comprobante-${orderId}.pdf`}
            canEmail={payment.user_id === user.id}
          />
        )}
      </div>
      <ResourceState {...resource} retry={resource.reload} />
      {error && <Notice>{error.message}</Notice>}
      {payment && (
        <article className="panel payment-detail">
          <PaymentStatus status={payment.status} />
          <h2>
            {payment.status === 'paid' && <CheckCircle2 size={28} />}{' '}
            {payment.course_title_snapshot}
          </h2>
          <Notice success={['paid', 'refunded'].includes(payment.status)}>{data.message}</Notice>
          {payment.payment_method === 'card' && (
            <PaymentBrands selected={payment.card_brand || ''} />
          )}
          <PaymentInstructions payment={payment} />
          <dl className="payment-facts">
            <div>
              <dt>Método de pago</dt>
              <dd>
                {paymentMethodLabel(payment.payment_method)}
                {payment.installments > 1 ? ` · ${payment.installments} meses sin intereses` : ''}
                {payment.points_mode && payment.points_mode !== 'NONE'
                  ? ` · ${payment.points_mode === 'MIXED' ? 'Puntos y pesos' : 'Puntos'}`
                  : ''}
              </dd>
            </div>
            <div>
              <dt>Alumno</dt>
              <dd>{payment.student_name}</dd>
            </div>
            <div>
              <dt>Horario</dt>
              <dd>{scheduleDate(payment.starts_at)}</dd>
            </div>
            <div>
              <dt>Importe de la reserva</dt>
              <dd>
                {currency(payment.amount)} {payment.currency}
              </dd>
            </div>
            <div>
              <dt>Reserva original</dt>
              <dd>#{payment.reservation_id}</dd>
            </div>
            <div>
              <dt>Referencia</dt>
              <dd>{payment.order_id}</dd>
            </div>
            {payment.provider_id && (
              <div>
                <dt>Cargo de Openpay</dt>
                <dd>{payment.provider_id}</dd>
              </div>
            )}
            {payment.card_last4 && (
              <div>
                <dt>Tarjeta</dt>
                <dd>
                  {payment.card_brand} ···· {payment.card_last4}
                </dd>
              </div>
            )}
            {payment.paid_at && (
              <div>
                <dt>Fecha de confirmación del pago</dt>
                <dd>{scheduleDate(payment.paid_at)}</dd>
              </div>
            )}
          </dl>
          <ReviewResolution payment={payment} user={user} onResolved={setResult} />
          {payment.points_used != null && (
            <div className="payment-points-receipt">
              <p>
                {payment.points_used} puntos aplicados, equivalentes a{' '}
                {currency(payment.points_paid_amount)} MXN.
              </p>
              {payment.points_caption && <p>{payment.points_caption}</p>}
            </div>
          )}
          <div className="payment-actions no-print">
            {['processing', 'pending', 'review'].includes(payment.status) && (
              <>
                <Button loading={busy} variant="secondary" onClick={refresh}>
                  <RefreshCw size={18} /> Consultar estado
                </Button>
                {payment.action_url &&
                  (payment.payment_method !== 'alipay' ||
                    settings.data?.methods?.includes('alipay')) && (
                    <a
                      className="button button-primary"
                      href={payment.action_url}
                      referrerPolicy="no-referrer"
                    >
                      {payment.payment_method === 'alipay'
                        ? 'Continuar con Alipay'
                        : 'Continuar con mi banco'}
                    </a>
                  )}
              </>
            )}
            {payment.status === 'failed' && (
              <ActionLink
                className="button button-primary"
                to={`/checkout/${payment.reservation_id}`}
              >
                Volver al checkout
              </ActionLink>
            )}
            {canPrint && !receipt && (
              <ActionLink className="button button-secondary" to={`/pagos/${orderId}/comprobante`}>
                <Printer size={18} /> Ver comprobante
              </ActionLink>
            )}
            <Link
              className="text-link"
              to={
                payment.user_id !== user.id && user.role !== 'student'
                  ? '/admin/pagos'
                  : '/mi-cuenta#mis-pagos'
              }
            >
              Volver a mis pagos
            </Link>
          </div>
          {receipt && canPrint && (
            <small>Comprobante de una operación sandbox de prueba. No es una factura fiscal.</small>
          )}
        </article>
      )}
    </section>
  );
}
export function MyPayments() {
  const [page, setPage] = useState(1);
  const resource = useResource(`/payments?page=${page}&limit=10`);
  return (
    <section className="my-reservations" id="mis-pagos">
      <div className="section-heading">
        <div>
          <span className="eyebrow">CADA PASO CUENTA</span>
          <h2>Mis pagos.</h2>
          <p>Consulta tus intentos, inscripciones y comprobantes.</p>
        </div>
        <Button variant="secondary" onClick={resource.reload}>
          Actualizar
        </Button>
      </div>
      <ResourceState {...resource} retry={resource.reload} />
      {resource.data?.data.length === 0 && (
        <div className="booking-empty">
          <CreditCard size={28} />
          <p>Tus pagos aparecerán aquí cuando completes una reserva.</p>
        </div>
      )}
      <div className="reservation-list">
        {resource.data?.data.map((payment) => (
          <article className="reservation-card" key={payment.id}>
            <div>
              <PaymentStatus status={payment.status} />
              <h3>{payment.course_title_snapshot}</h3>
              <p>
                {currency(payment.amount)} MXN · Reserva #{payment.reservation_id}
              </p>
              <small>{scheduleDate(payment.created_at)}</small>
            </div>
            <ActionLink className="button button-secondary" to={`/pagos/${payment.order_id}`}>
              Ver detalle
            </ActionLink>
          </article>
        ))}
      </div>
      {resource.data?.total > 0 && <Pagination {...resource.data} onPage={setPage} />}
    </section>
  );
}
export function AdminPayments() {
  const [page, setPage] = useState(1),
    [search, setSearch] = useState(''),
    [status, setStatus] = useState('');
  const resource = useResource(
    `/admin/payments?page=${page}&search=${encodeURIComponent(search)}&status=${status}`,
  );
  const { user } = useAuth();
  const verification = useResource(
    user.role === 'superadmin' ? '/admin/payments-webhook-verification' : null,
  );
  return (
    <>
      <div className="admin-heading">
        <div>
          <span className="eyebrow">CADA INSCRIPCIÓN TIENE SU HISTORIA</span>
          <h1>Pagos.</h1>
          <p>Consulta cargos sandbox, conciliaciones y pagos que necesitan revisión.</p>
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            resource.reload();
            verification.reload();
          }}
        >
          Actualizar
        </Button>
      </div>
      <section className="panel">
        <Form
          className="admin-search booking-filters"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            setSearch(data.get('search'));
            setStatus(data.get('status'));
            setPage(1);
          }}
        >
          <Field
            name="search"
            type="search"
            maxLength={100}
            aria-label="Buscar pagos"
            placeholder="Alumno, correo, curso o referencia…"
            label="Buscar pagos"
          />
          <SelectField name="status" aria-label="Estado del pago" label="Estado del pago">
            <option value="">Todos los estados</option>
            {['processing', 'pending', 'paid', 'failed', 'review', 'refunded'].map((value) => (
              <option key={value} value={value}>
                {paymentLabel(value)}
              </option>
            ))}
          </SelectField>
          <Button variant="secondary">Filtrar</Button>
        </Form>
        <p className="muted">
          Abre el detalle de un pago en proceso y usa «Consultar estado» para conciliar con Openpay.
          Los casos en revisión conservan el cargo para su seguimiento.
        </p>
        <ResourceState {...resource} retry={resource.reload} />
        {resource.data?.data.length === 0 && (
          <div className="booking-empty">
            <CreditCard size={28} />
            <p>No hay pagos con estos filtros.</p>
          </div>
        )}
        {resource.data?.data.length > 0 && (
          <div className="table-scroll">
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Alumno</TableCell>
                  <TableCell>Curso y reserva</TableCell>
                  <TableCell>Importe</TableCell>
                  <TableCell>Estado</TableCell>
                  <TableCell>Detalle</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {resource.data.data.map((payment) => (
                  <TableRow key={payment.id}>
                    <TableCell>
                      <strong>{payment.student_name}</strong>
                      <small>{payment.email}</small>
                    </TableCell>
                    <TableCell>
                      <strong>{payment.course_title_snapshot}</strong>
                      <small>
                        Reserva #{payment.reservation_id} · Horario #{payment.schedule_id}
                      </small>
                    </TableCell>
                    <TableCell>{currency(payment.amount)}</TableCell>
                    <TableCell>
                      <PaymentStatus status={payment.status} />
                      {payment.reason && (
                        <small>
                          {{
                            no_capacity: 'Sin cupo al confirmar',
                            reservation_cancelled: 'Reserva cancelada',
                            schedule_started: 'Horario iniciado',
                            schedule_changed: 'Horario reprogramado',
                            amount_mismatch: 'Diferencia de importe o moneda',
                            another_reservation: 'Otra reserva vigente',
                            another_payment: 'Otro intento de pago',
                            provider_status: 'Estado por revisar',
                          }[payment.reason] || 'Consulta el detalle'}
                        </small>
                      )}
                    </TableCell>
                    <TableCell>
                      <Link className="inline-link" to={`/pagos/${payment.order_id}`}>
                        Ver pago
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {resource.data?.total > 0 && <Pagination {...resource.data} onPage={setPage} />}
      </section>
      {verification.data?.verification && (
        <section className="panel webhook-verification">
          <h2>Verificación del webhook</h2>
          <p>Código recibido para completar el alta en tu dashboard de Openpay sandbox:</p>
          <code>{verification.data.verification.code}</code>
          <small>{scheduleDate(verification.data.verification.received_at)}</small>
        </section>
      )}
    </>
  );
}
