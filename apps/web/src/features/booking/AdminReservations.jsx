import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarCheck2 } from 'lucide-react';
import { Button, currency, Pagination, ResourceState } from '../../components/ui';
import { useResource } from '../../hooks/useResource';
import { HoldCountdown, ReservationStatus, scheduleDate } from './shared';

export default function AdminReservations() {
  const [params] = useSearchParams();
  const schedule = /^[1-9]\d*$/.test(params.get('horario') || '') ? params.get('horario') : '';
  const [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(1);
  const resource = useResource(
    `/admin/reservations?search=${encodeURIComponent(search)}&status=${status}&page=${page}${schedule ? `&scheduleId=${schedule}` : ''}`,
  );
  return (
    <>
      <div className="admin-heading">
        <div>
          <span className="eyebrow">CADA RESERVA ES UN NUEVO COMIENZO</span>
          <h1>Reservas.</h1>
          <p>Consulta apartados, vencimientos y el historial de tus alumnos.</p>
        </div>
        <Button variant="secondary" onClick={resource.reload}>
          Actualizar
        </Button>
      </div>
      <section className="panel">
        <form
          className="admin-search booking-filters"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            setSearch(data.get('search'));
            setStatus(data.get('status'));
            setPage(1);
          }}
        >
          <input
            type="search"
            name="search"
            maxLength={100}
            placeholder="Alumno, correo o curso…"
            aria-label="Buscar reservas"
          />
          <select name="status" aria-label="Estado de la reserva">
            <option value="">Todos los estados</option>
            <option value="held">Apartados vigentes</option>
            <option value="expired">Vencidas</option>
            <option value="cancelled">Canceladas</option>
            <option value="confirmed">Confirmadas</option>
          </select>
          <Button variant="secondary">Filtrar</Button>
        </form>
        {schedule && (
          <p className="muted">
            Horario #{schedule} ·{' '}
            <Link className="inline-link" to="/admin/reservas">
              Ver todas las reservas
            </Link>
          </p>
        )}
        <p className="muted">
          Fechas y horas de Ciudad de México. Los apartados vencen automáticamente a los 15 minutos.
        </p>
        <ResourceState {...resource} retry={resource.reload} />
        {resource.data?.data.length === 0 && (
          <div className="booking-empty">
            <CalendarCheck2 size={28} />
            <p>No hay reservas con estos filtros.</p>
          </div>
        )}
        {resource.data?.data.length > 0 && (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Alumno</th>
                  <th>Curso y horario</th>
                  <th>Importe</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {resource.data.data.map((reservation) => (
                  <tr key={reservation.id}>
                    <td>
                      <strong>{reservation.student_name}</strong>
                      <small>{reservation.email}</small>
                    </td>
                    <td>
                      <strong>{reservation.course_title_snapshot}</strong>
                      <small>
                        {scheduleDate(reservation.starts_at)} · Horario #{reservation.schedule_id} ·
                        Reserva #{reservation.id}
                      </small>
                    </td>
                    <td>{currency(reservation.price_snapshot)}</td>
                    <td>
                      <ReservationStatus status={reservation.status} />
                      {reservation.status === 'held' && (
                        <HoldCountdown
                          expiresAt={reservation.expires_at}
                          serverNow={reservation.server_now}
                          onExpired={resource.reload}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {resource.data && resource.data.total > 0 && (
          <Pagination {...resource.data} onPage={setPage} />
        )}
      </section>
    </>
  );
}
