import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck2 } from 'lucide-react';
import { api } from '../../services/api';
import { useResource } from '../../hooks/useResource';
import {
  Button,
  currency,
  Modal,
  Notice,
  Pagination,
  ResourceState,
  ActionLink,
} from '../../components/ui';
import { HoldCountdown, ReservationStatus, scheduleDate } from './shared';
export default function MyReservations() {
  const [page, setPage] = useState(1),
    [cancel, setCancel] = useState(null),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(null),
    [message, setMessage] = useState('');
  const resource = useResource(`/reservations?page=${page}&limit=10`);
  async function cancelHold() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setMessage('');
    try {
      const result = await api(`/reservations/${cancel.id}/cancel`, {
        method: 'POST',
        body: {},
      });
      setMessage(result.message);
      setCancel(null);
      resource.reload();
    } catch (error) {
      setError(error);
      setCancel(null);
      resource.reload();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="my-reservations" id="mis-reservas">
      <div className="section-heading">
        <div>
          <span className="eyebrow">UN LUGAR PARA TU SIGUIENTE PASO</span>
          <h2>Mis reservas.</h2>
          <p>
            Los apartados duran 15 minutos. Al vencer o cancelarse, el lugar vuelve a estar
            disponible.
          </p>
        </div>
        <Button variant="secondary" onClick={resource.reload}>
          Actualizar
        </Button>
      </div>
      {error && <Notice>{error.message}</Notice>}
      {message && <Notice success>{message}</Notice>}
      <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
      {resource.data?.data.length === 0 && (
        <div className="booking-empty">
          <CalendarCheck2 size={28} />
          <p>Aún no tienes reservas. Explora los cursos y elige el horario que vaya contigo.</p>
        </div>
      )}
      <div className="reservation-list">
        {resource.data?.data.map((reservation) => (
          <article key={reservation.id} className="reservation-card">
            <div>
              <ReservationStatus status={reservation.status} />
              <h3>{reservation.course_title_snapshot}</h3>
              <p>
                {scheduleDate(reservation.starts_at)} — {scheduleDate(reservation.ends_at)}
              </p>
              <small>
                Reserva #{reservation.id} · {currency(reservation.price_snapshot)} MXN
              </small>
            </div>
            <div className="reservation-actions">
              {reservation.status === 'held' && (
                <>
                  <HoldCountdown
                    expiresAt={reservation.expires_at}
                    serverNow={reservation.server_now}
                    onExpired={resource.reload}
                  />
                  <span className="muted">Apartado temporal, pendiente de pago.</span>
                  <ActionLink className="button button-primary" to={`/checkout/${reservation.id}`}>
                    Completar inscripción
                  </ActionLink>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setError(null);
                      setCancel(reservation);
                    }}
                  >
                    Cancelar apartado
                  </Button>
                </>
              )}
            </div>
          </article>
        ))}
      </div>
      {resource.data && resource.data.total > 0 && (
        <Pagination {...resource.data} onPage={setPage} />
      )}
      {cancel && (
        <Modal
          title="¿Cancelar este apartado?"
          onClose={() => {
            if (!busy) setCancel(null);
          }}
        >
          <p>
            Se liberará tu lugar para <strong>{cancel.course_title_snapshot}</strong>. Esta acción
            no genera ningún cargo. Si ya iniciaste un pago, consulta su estado en Mis pagos;
            cancelar el apartado no cancela ese pago.
          </p>
          <div className="modal-actions">
            <Button variant="secondary" disabled={busy} onClick={() => setCancel(null)}>
              Conservar apartado
            </Button>
            <Button loading={busy} onClick={cancelHold}>
              Sí, cancelar apartado
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}
