import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Clock3, Users } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useResource } from '../../hooks/useResource';
import { api } from '../../services/api';
import { Button, Notice, Pagination, ResourceState, ActionLink } from '../../components/ui';
import { scheduleDate } from './shared';
export default function CourseSchedules({ slug }) {
  const { user } = useAuth();
  const [page, setPage] = useState(1),
    [busy, setBusy] = useState(null);
  const [error, setError] = useState(null),
    [message, setMessage] = useState('');
  const resource = useResource(
    `/courses/${encodeURIComponent(slug)}/schedules?page=${page}&limit=6`,
  );
  async function reserve(scheduleId) {
    if (busy !== null) return;
    setBusy(scheduleId);
    setError(null);
    setMessage('');
    try {
      const result = await api('/reservations', {
        method: 'POST',
        body: {
          scheduleId,
        },
      });
      setMessage(result.message);
      resource.reload();
    } catch (error) {
      setError(error);
      resource.reload();
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="course-schedules" id="horarios">
      <div className="section-heading">
        <div>
          <span className="eyebrow">HAZ ESPACIO PARA TU SIGUIENTE PASO</span>
          <h2>Elige tu horario.</h2>
          <p>Hora de Ciudad de México. Aparta un lugar durante 15 minutos, sin cargos.</p>
        </div>
      </div>
      {error && <Notice>{error.message}</Notice>}
      {message && (
        <Notice success>
          {message}{' '}
          <Link to="/mi-cuenta#mis-reservas" className="inline-link">
            Ver mis reservas
          </Link>
        </Notice>
      )}
      <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />
      {resource.data?.data.length === 0 && (
        <div className="booking-empty">
          <CalendarDays size={27} />
          <p>
            Todavía no hay horarios disponibles para este curso. Vuelve pronto para encontrar tu
            siguiente oportunidad.
          </p>
        </div>
      )}
      <div className="schedule-grid">
        {resource.data?.data.map((schedule) => (
          <article className="schedule-card" key={schedule.id}>
            <span className="schedule-icon">
              <CalendarDays size={23} />
            </span>
            <h3>{scheduleDate(schedule.starts_at)}</h3>
            <p>
              <Clock3 size={16} />
              Hasta {scheduleDate(schedule.ends_at)}
            </p>
            <p>
              <Users size={16} />
              {schedule.available}{' '}
              {Number(schedule.available) === 1 ? 'lugar disponible' : 'lugares disponibles'}
            </p>
            {Number(schedule.available) === 0 ? (
              <Button disabled variant="secondary">
                Sin lugares disponibles
              </Button>
            ) : user ? (
              <Button
                loading={busy === schedule.id}
                disabled={busy !== null}
                onClick={() => reserve(schedule.id)}
              >
                Apartar mi lugar
              </Button>
            ) : (
              <ActionLink
                to="/login"
                state={{
                  from: `/cursos/${slug}`,
                }}
                className="button button-primary"
              >
                Inicia sesión para reservar
              </ActionLink>
            )}
          </article>
        ))}
      </div>
      {resource.data && resource.data.total > resource.data.limit && (
        <Pagination {...resource.data} onPage={setPage} />
      )}
    </section>
  );
}
