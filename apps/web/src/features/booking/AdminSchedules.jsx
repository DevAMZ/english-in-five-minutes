import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ListChecks, Pencil, Plus } from 'lucide-react';
import { api } from '../../services/api';
import { useResource } from '../../hooks/useResource';
import {
  Button,
  Field,
  Modal,
  Notice,
  Pagination,
  ResourceState,
  SelectField,
  Form,
  TableCell,
  TableRow,
  TableHead,
  TableBody,
  Table,
} from '../../components/ui';
import CoursePicker from './CoursePicker';
import { localInput, scheduleDate } from './shared';
function ScheduleForm({ schedule, onClose, onSaved }) {
  const [selected, setSelected] = useState(
    schedule
      ? {
          id: schedule.course_id,
          title: schedule.course_title,
        }
      : null,
  );
  const [data, setData] = useState({
    startsAt: localInput(schedule?.starts_at),
    endsAt: localInput(schedule?.ends_at),
    capacity: schedule?.capacity || '',
    status: schedule?.status || 'active',
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(null);
  const committed = Number(schedule?.occupied || 0) > 0;
  const change = (event) =>
    setData((value) => ({
      ...value,
      [event.target.name]: event.target.value,
    }));
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (!selected) {
      setError({
        message: 'Selecciona el curso para este horario.',
      });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api('/admin/schedules', {
        method: 'POST',
        body: {
          id: schedule?.id || null,
          courseId: selected.id,
          ...data,
          capacity: Number(data.capacity),
        },
      });
      onSaved();
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={schedule ? 'Editar horario' : 'Crear horario'}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <p>Las fechas y horas se capturan en hora de Ciudad de México.</p>
      {error && <Notice>{error.message}</Notice>}
      {committed && (
        <Notice>
          Hay {schedule.occupied} lugares comprometidos. Puedes ajustar el cupo y el estado; el
          curso y las fechas deben conservarse.
        </Notice>
      )}
      <Form className="stack-form" onSubmit={submit}>
        <CoursePicker selected={selected} onSelect={setSelected} disabled={committed} />
        <Field
          label="Fecha y hora de inicio"
          name="startsAt"
          type="datetime-local"
          required
          value={data.startsAt}
          onChange={change}
          disabled={committed}
          error={error?.fields?.startsAt}
        />
        <Field
          label="Fecha y hora de fin"
          name="endsAt"
          type="datetime-local"
          required
          value={data.endsAt}
          onChange={change}
          disabled={committed}
          error={error?.fields?.endsAt}
        />
        <div className="form-row">
          <Field
            label="Cupo total"
            name="capacity"
            type="number"
            required
            min={Math.max(1, Number(schedule?.occupied || 0))}
            max={2147483647}
            step={1}
            value={data.capacity}
            onChange={change}
            error={error?.fields?.capacity}
          />
          <SelectField
            name="status"
            value={data.status}
            onChange={change}
            label="Estado del horario"
          >
            <option value="active">Activo</option>
            <option value="inactive">Inactivo</option>
          </SelectField>
        </div>
        <p className="muted">
          Desactivar un horario impide nuevas reservas y conserva las existentes.
        </p>
        <Button loading={busy}>Guardar horario</Button>
      </Form>
    </Modal>
  );
}
export default function AdminSchedules() {
  const [search, setSearch] = useState(''),
    [page, setPage] = useState(1),
    [editing, setEditing] = useState(undefined);
  const [message, setMessage] = useState('');
  const resource = useResource(
    `/admin/schedules?search=${encodeURIComponent(search)}&page=${page}`,
  );
  return (
    <>
      <div className="admin-heading">
        <div>
          <span className="eyebrow">UN ESPACIO PARA CADA OBJETIVO</span>
          <h1>Horarios y cupos.</h1>
          <p>Organiza las próximas clases y consulta los lugares disponibles.</p>
        </div>
        <Button onClick={() => setEditing(null)}>
          <Plus size={18} />
          Nuevo horario
        </Button>
      </div>
      {message && <Notice success>{message}</Notice>}
      <section className="panel">
        <Form
          className="admin-search"
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(new FormData(event.currentTarget).get('search'));
            setPage(1);
          }}
        >
          <Field
            name="search"
            type="search"
            maxLength={100}
            placeholder="Buscar por curso…"
            aria-label="Buscar horarios por curso"
            label="Buscar horarios por curso"
          />
          <Button variant="secondary">Buscar</Button>
          <Button type="button" variant="secondary" onClick={resource.reload}>
            Actualizar cupos
          </Button>
        </Form>
        <p className="muted">
          Hora de Ciudad de México. Los apartados vencidos ya no ocupan lugares.
        </p>
        <ResourceState {...resource} retry={resource.reload} />
        {resource.data?.data.length === 0 && (
          <div className="booking-empty">
            <CalendarDays size={28} />
            <p>
              Aún no hay horarios para mostrar. Crea uno para que los alumnos puedan apartar su
              lugar.
            </p>
          </div>
        )}
        {resource.data?.data.length > 0 && (
          <div className="table-scroll">
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Curso</TableCell>
                  <TableCell>Inicio y fin</TableCell>
                  <TableCell>Cupo</TableCell>
                  <TableCell>Estado</TableCell>
                  <TableCell>Acciones</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {resource.data.data.map((schedule) => (
                  <TableRow key={schedule.id}>
                    <TableCell>
                      <strong>{schedule.course_title || 'Curso sin título'}</strong>
                      <small>Horario #{schedule.id}</small>
                    </TableCell>
                    <TableCell>
                      <strong>{scheduleDate(schedule.starts_at)}</strong>
                      <small>Hasta {scheduleDate(schedule.ends_at)}</small>
                    </TableCell>
                    <TableCell>
                      <strong>
                        {schedule.available} disponibles de {schedule.capacity}
                      </strong>
                      <small>{schedule.occupied} comprometidos</small>
                    </TableCell>
                    <TableCell>
                      <span
                        className={`status status-${schedule.status === 'active' ? 'published' : 'inactive'}`}
                      >
                        {schedule.status === 'active' ? 'Activo' : 'Inactivo'}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="table-actions">
                        <Button
                          className="icon-button"
                          aria-label={`Editar horario ${schedule.id}`}
                          onClick={() => setEditing(schedule)}
                          type="button"
                        >
                          <Pencil size={18} />
                        </Button>
                        <Link
                          to={`/admin/reservas?horario=${schedule.id}`}
                          className="icon-button"
                          aria-label={`Ver reservas del horario ${schedule.id}`}
                        >
                          <ListChecks size={18} />
                        </Link>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {resource.data && resource.data.total > 0 && (
          <Pagination {...resource.data} onPage={setPage} />
        )}
      </section>
      {editing !== undefined && (
        <ScheduleForm
          schedule={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            setMessage('Horario guardado correctamente.');
            resource.reload();
          }}
        />
      )}
    </>
  );
}
