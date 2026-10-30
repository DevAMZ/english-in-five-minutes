import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  BookOpen,
  CircleCheck,
  FilePenLine,
  GraduationCap,
  Pencil,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useResource } from '../../hooks/useResource';
import { api } from '../../services/api';
import {
  Button,
  currency,
  dateLabel,
  Field,
  levelLabel,
  Modal,
  Notice,
  Pagination,
  ResourceState,
  roleLabel,
} from '../../components/ui';

const statusLabel = (status) =>
  ({ draft: 'Borrador', published: 'Publicado', inactive: 'Inactivo' })[status];
const slugify = (title) =>
  title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 150);
export function DashboardPage() {
  const { user } = useAuth(),
    resource = useResource('/admin/dashboard');
  const courses = useResource('/admin/courses?limit=5');
  return (
    <>
      <div className="admin-heading">
        <div>
          <span className="eyebrow">CADA PASO CUENTA</span>
          <h1>Vamos por más, {user.first_name}.</h1>
          <p>Aquí comienza el siguiente capítulo de tu academia.</p>
        </div>
        <Link to="/admin/cursos" className="button button-primary">
          <Plus size={18} />
          Gestionar cursos
        </Link>
      </div>
      <ResourceState {...resource} retry={resource.reload} />
      {resource.data && (
        <div className="stat-grid">
          {[
            [
              'Alumnos activos',
              resource.data.students,
              GraduationCap,
              'Personas construyendo su siguiente paso',
            ],
            [
              'Cursos publicados',
              resource.data.published_courses,
              BookOpen,
              'Disponibles en el catálogo público',
            ],
            [
              'Borradores',
              resource.data.draft_courses,
              FilePenLine,
              'Ideas listas para seguir creciendo',
            ],
            [
              'Administradores',
              resource.data.administrators,
              ShieldCheck,
              'El equipo que hace todo posible',
            ],
          ].map(([label, value, Icon, description]) => (
            <article className="stat-card" key={label}>
              <span className="stat-icon">
                <Icon size={22} />
              </span>
              <span>{label}</span>
              <strong>{value}</strong>
              <small>{description}</small>
            </article>
          ))}
        </div>
      )}
      <section className="admin-welcome">
        <div>
          <span className="eyebrow">TU ACADEMIA, TU VISIÓN</span>
          <h2>
            Pequeños pasos.
            <br />
            Grandes oportunidades.
          </h2>
          <p>Construye experiencias que ayuden a otros a encontrar su voz.</p>
          <Link to="/" className="text-link">
            Visitar el sitio <ArrowUpRight size={18} />
          </Link>
        </div>
        <span className="welcome-mark">5′</span>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <h2>Cursos recientes</h2>
          <Link className="text-link" to="/admin/cursos">
            Ver todos <ArrowUpRight size={17} />
          </Link>
        </div>
        <ResourceState
          {...courses}
          retry={courses.reload}
          empty={courses.data?.data.length === 0}
        />
        {courses.data?.data.length > 0 && (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Curso</th>
                  <th>Nivel</th>
                  <th>Precio</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {courses.data.data.map((course) => (
                  <tr key={course.id}>
                    <td>
                      <strong>{course.title || 'Sin título'}</strong>
                      <small>{course.summary}</small>
                    </td>
                    <td>{levelLabel(course.level)}</td>
                    <td>{course.price ? currency(course.price) : 'Pendiente'}</td>
                    <td>
                      <span className={`status status-${course.status}`}>
                        {statusLabel(course.status)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
function SearchForm({ onSearch }) {
  return (
    <form
      className="admin-search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(new FormData(event.currentTarget).get('search'));
      }}
    >
      <input
        name="search"
        type="search"
        maxLength={100}
        placeholder="Buscar…"
        aria-label="Buscar registros"
      />
      <Button variant="secondary">Buscar</Button>
    </form>
  );
}
function CourseForm({ course, onSaved, onClose }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(null);
  const [slug, setSlug] = useState(course?.slug || ''),
    [slugEdited, setSlugEdited] = useState(!!course);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError(null);
    try {
      await api('/admin/courses', {
        method: 'POST',
        body: {
          ...fields,
          id: course?.id || null,
          price: fields.price === '' ? null : fields.price,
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
    <Modal title={course ? 'Editar curso' : 'Crear curso'} onClose={onClose}>
      {error && <Notice>{error.message}</Notice>}
      <form className="stack-form" onSubmit={submit}>
        <Field
          label="Título"
          name="title"
          maxLength={120}
          defaultValue={course?.title || ''}
          onChange={(event) => {
            if (!slugEdited) setSlug(slugify(event.target.value));
          }}
          error={error?.fields?.title}
        />
        <Field
          label="Identificador de la página"
          name="slug"
          required
          maxLength={150}
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
          value={slug}
          onChange={(event) => {
            setSlugEdited(true);
            setSlug(event.target.value);
          }}
          hint="Se utiliza en la dirección del curso. Ejemplo: ingles-desde-cero."
          error={error?.fields?.slug}
        />
        <Field
          label="Descripción corta"
          name="summary"
          maxLength={250}
          defaultValue={course?.summary || ''}
          error={error?.fields?.summary}
        />
        <label className="field">
          <span>Descripción completa</span>
          <textarea
            name="description"
            rows={5}
            maxLength={20000}
            defaultValue={course?.description || ''}
          />
          {error?.fields?.description && (
            <small className="field-error">{error.fields.description}</small>
          )}
        </label>
        <div className="form-row">
          <Field
            label="Precio en MXN"
            name="price"
            type="number"
            min="0.01"
            max="99999999.99"
            step="0.01"
            defaultValue={course?.price || ''}
            error={error?.fields?.price}
          />
          <label className="field">
            <span>Nivel</span>
            <select name="level" defaultValue={course?.level || 'beginner'}>
              <option value="beginner">Principiante</option>
              <option value="intermediate">Intermedio</option>
              <option value="advanced">Avanzado</option>
            </select>
          </label>
        </div>
        <label className="field">
          <span>Estado</span>
          <select name="status" defaultValue={course?.status || 'draft'}>
            <option value="draft">Borrador</option>
            <option value="published">Publicado</option>
            <option value="inactive">Inactivo</option>
          </select>
          <small>Para publicar, completa el título, las descripciones y el precio.</small>
        </label>
        <Button loading={busy}>Guardar curso</Button>
      </form>
    </Modal>
  );
}
export function AdminCoursesPage() {
  const [search, setSearch] = useState(''),
    [page, setPage] = useState(1),
    [editing, setEditing] = useState(undefined);
  const resource = useResource(`/admin/courses?search=${encodeURIComponent(search)}&page=${page}`);
  return (
    <>
      <div className="admin-heading">
        <div>
          <span className="eyebrow">DA FORMA A TU ACADEMIA</span>
          <h1>Tus cursos.</h1>
          <p>Prepara, publica y actualiza el catálogo de aprendizaje.</p>
        </div>
        <Button onClick={() => setEditing(null)}>
          <Plus size={18} />
          Nuevo curso
        </Button>
      </div>
      <section className="panel">
        <SearchForm
          onSearch={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
        <ResourceState
          {...resource}
          retry={resource.reload}
          empty={resource.data?.data.length === 0}
        />
        {resource.data?.data.length > 0 && (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Curso</th>
                  <th>Nivel</th>
                  <th>Precio</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {resource.data.data.map((course) => (
                  <tr key={course.id}>
                    <td>
                      <strong>{course.title || 'Sin título'}</strong>
                      <small>{course.summary}</small>
                    </td>
                    <td>{levelLabel(course.level)}</td>
                    <td>{course.price ? currency(course.price) : 'Pendiente'}</td>
                    <td>
                      <span className={`status status-${course.status}`}>
                        {statusLabel(course.status)}
                      </span>
                    </td>
                    <td>
                      <button
                        className="icon-button"
                        aria-label={`Editar ${course.title}`}
                        onClick={() => setEditing(course)}
                      >
                        <Pencil size={18} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {resource.data && <Pagination {...resource.data} onPage={setPage} />}
      </section>
      {editing !== undefined && (
        <CourseForm
          course={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            resource.reload();
          }}
        />
      )}
    </>
  );
}
function AccessForm({ user, onClose, onSaved }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(null);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const result = await api(`/admin/users/${user.id}/access`, {
        method: 'PATCH',
        body: { role: fields.role, active: fields.active === 'true' },
      });
      onSaved(result.message);
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Administrar acceso" onClose={onClose}>
      <p>
        {user.first_name} {user.last_name} · {user.email}
      </p>
      {error && <Notice>{error.message}</Notice>}
      <form className="stack-form" onSubmit={submit}>
        <label className="field">
          <span>Rol</span>
          <select name="role" defaultValue={user.role}>
            <option value="student">Alumno</option>
            <option value="admin">Administrador</option>
            <option value="superadmin">Superadministrador</option>
          </select>
        </label>
        <label className="field">
          <span>Estado de la cuenta</span>
          <select name="active" defaultValue={String(!!user.active)}>
            <option value="true">Activa</option>
            <option value="false">Inactiva</option>
          </select>
        </label>
        <p className="muted">
          Al guardar, se cerrarán las sesiones de esta cuenta para aplicar los permisos.
        </p>
        <Button loading={busy}>Guardar acceso</Button>
      </form>
    </Modal>
  );
}
export function AdminUsersPage() {
  const [search, setSearch] = useState(''),
    [page, setPage] = useState(1),
    [editing, setEditing] = useState(null),
    [message, setMessage] = useState('');
  const resource = useResource(`/admin/users?search=${encodeURIComponent(search)}&page=${page}`);
  return (
    <>
      <div className="admin-heading">
        <div>
          <span className="eyebrow">LAS PERSONAS DETRÁS DE CADA PASO</span>
          <h1>Usuarios.</h1>
          <p>Administra el acceso de alumnos y del equipo de la academia.</p>
        </div>
      </div>
      {message && <Notice success>{message}</Notice>}
      <section className="panel">
        <SearchForm
          onSearch={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
        <ResourceState
          {...resource}
          retry={resource.reload}
          empty={resource.data?.data.length === 0}
        />
        {resource.data?.data.length > 0 && (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Rol</th>
                  <th>Estado</th>
                  <th>Fecha de registro</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {resource.data.data.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <strong>
                        {user.first_name} {user.last_name}
                      </strong>
                      <small>{user.email}</small>
                    </td>
                    <td>{roleLabel(user.role)}</td>
                    <td>
                      <span
                        className={`status ${user.active ? 'status-published' : 'status-inactive'}`}
                      >
                        {user.active ? 'Activa' : 'Inactiva'}
                      </span>
                    </td>
                    <td>{dateLabel(user.created_at)}</td>
                    <td>
                      <button
                        className="icon-button"
                        aria-label={`Administrar acceso de ${user.first_name}`}
                        onClick={() => setEditing(user)}
                      >
                        <ShieldCheck size={19} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {resource.data && <Pagination {...resource.data} onPage={setPage} />}
      </section>
      {editing && (
        <AccessForm
          user={editing}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setMessage(message);
            setEditing(null);
            resource.reload();
          }}
        />
      )}
    </>
  );
}
export function AuditPage() {
  const [page, setPage] = useState(1),
    resource = useResource(`/admin/audit?page=${page}`);
  const actions = {
    'schedule.saved': 'Horario guardado',
    'reservation.held': 'Lugar apartado',
    'reservation.cancelled': 'Apartado cancelado',
    'course.saved': 'Curso guardado',
    'user.access_changed': 'Acceso actualizado',
    'password.reset': 'Contraseña restablecida',
  };
  return (
    <>
      <div className="admin-heading">
        <div>
          <span className="eyebrow">CADA CAMBIO TIENE UNA HISTORIA</span>
          <h1>Bitácora.</h1>
          <p>Consulta las operaciones registradas en la academia.</p>
        </div>
      </div>
      <section className="panel">
        <ResourceState
          {...resource}
          retry={resource.reload}
          empty={resource.data?.data.length === 0}
        />
        {resource.data?.data.length > 0 && (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Operación</th>
                  <th>Realizada por</th>
                  <th>Referencia</th>
                  <th>Fecha</th>
                </tr>
              </thead>
              <tbody>
                {resource.data.data.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{actions[row.action] || 'Operación administrativa'}</strong>
                      {row.detail?.title && <small>{row.detail.title}</small>}
                    </td>
                    <td>{row.actor || 'Sistema'}</td>
                    <td>#{row.entity_id}</td>
                    <td>{dateLabel(row.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {resource.data && <Pagination {...resource.data} onPage={setPage} />}
      </section>
    </>
  );
}
