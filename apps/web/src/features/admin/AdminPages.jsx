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
  ActionLink,
  TableCell,
  TableRow,
  TableHead,
  TableBody,
  Table,
  Form,
  SelectField,
} from '../../components/ui';
const statusLabel = (status) =>
  ({
    draft: 'Borrador',
    published: 'Publicado',
    inactive: 'Inactivo',
  })[status];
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
        <ActionLink to="/admin/cursos" className="button button-primary">
          <Plus size={18} />
          Gestionar cursos
        </ActionLink>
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
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Curso</TableCell>
                  <TableCell>Nivel</TableCell>
                  <TableCell>Precio</TableCell>
                  <TableCell>Estado</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {courses.data.data.map((course) => (
                  <TableRow key={course.id}>
                    <TableCell>
                      <strong>{course.title || 'Sin título'}</strong>
                      <small>{course.summary}</small>
                    </TableCell>
                    <TableCell>{levelLabel(course.level)}</TableCell>
                    <TableCell>{course.price ? currency(course.price) : 'Pendiente'}</TableCell>
                    <TableCell>
                      <span className={`status status-${course.status}`}>
                        {statusLabel(course.status)}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </>
  );
}
function SearchForm({ onSearch }) {
  return (
    <Form
      className="admin-search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(new FormData(event.currentTarget).get('search'));
      }}
    >
      <Field
        name="search"
        type="search"
        maxLength={100}
        placeholder="Buscar…"
        aria-label="Buscar registros"
        label="Buscar registros"
      />
      <Button variant="secondary">Buscar</Button>
    </Form>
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
      <Form className="stack-form" onSubmit={submit}>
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
        <Field
          name="description"
          rows={5}
          maxLength={20000}
          defaultValue={course?.description || ''}
          label="Descripción completa"
          error={error?.fields?.description}
          multiline
        />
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
          <SelectField name="level" defaultValue={course?.level || 'beginner'} label="Nivel">
            <option value="beginner">Principiante</option>
            <option value="intermediate">Intermedio</option>
            <option value="advanced">Avanzado</option>
          </SelectField>
        </div>
        <SelectField
          name="status"
          defaultValue={course?.status || 'draft'}
          label="Estado"
          hint="Para publicar, completa el título, las descripciones y el precio."
        >
          <option value="draft">Borrador</option>
          <option value="published">Publicado</option>
          <option value="inactive">Inactivo</option>
        </SelectField>
        <Button loading={busy}>Guardar curso</Button>
      </Form>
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
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Curso</TableCell>
                  <TableCell>Nivel</TableCell>
                  <TableCell>Precio</TableCell>
                  <TableCell>Estado</TableCell>
                  <TableCell>Acciones</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {resource.data.data.map((course) => (
                  <TableRow key={course.id}>
                    <TableCell>
                      <strong>{course.title || 'Sin título'}</strong>
                      <small>{course.summary}</small>
                    </TableCell>
                    <TableCell>{levelLabel(course.level)}</TableCell>
                    <TableCell>{course.price ? currency(course.price) : 'Pendiente'}</TableCell>
                    <TableCell>
                      <span className={`status status-${course.status}`}>
                        {statusLabel(course.status)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Button
                        className="icon-button"
                        aria-label={`Editar ${course.title}`}
                        onClick={() => setEditing(course)}
                        type="button"
                      >
                        <Pencil size={18} />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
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
        body: {
          role: fields.role,
          active: fields.active === 'true',
        },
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
      <Form className="stack-form" onSubmit={submit}>
        <SelectField name="role" defaultValue={user.role} label="Rol">
          <option value="student">Alumno</option>
          <option value="admin">Administrador</option>
          <option value="superadmin">Superadministrador</option>
        </SelectField>
        <SelectField name="active" defaultValue={String(!!user.active)} label="Estado de la cuenta">
          <option value="true">Activa</option>
          <option value="false">Inactiva</option>
        </SelectField>
        <p className="muted">
          Al guardar, se cerrarán las sesiones de esta cuenta para aplicar los permisos.
        </p>
        <Button loading={busy}>Guardar acceso</Button>
      </Form>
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
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Nombre</TableCell>
                  <TableCell>Rol</TableCell>
                  <TableCell>Estado</TableCell>
                  <TableCell>Fecha de registro</TableCell>
                  <TableCell>Acciones</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {resource.data.data.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell>
                      <strong>
                        {user.first_name} {user.last_name}
                      </strong>
                      <small>{user.email}</small>
                    </TableCell>
                    <TableCell>{roleLabel(user.role)}</TableCell>
                    <TableCell>
                      <span
                        className={`status ${user.active ? 'status-published' : 'status-inactive'}`}
                      >
                        {user.active ? 'Activa' : 'Inactiva'}
                      </span>
                    </TableCell>
                    <TableCell>{dateLabel(user.created_at)}</TableCell>
                    <TableCell>
                      <Button
                        className="icon-button"
                        aria-label={`Administrar acceso de ${user.first_name}`}
                        onClick={() => setEditing(user)}
                        type="button"
                      >
                        <ShieldCheck size={19} />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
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
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Operación</TableCell>
                  <TableCell>Realizada por</TableCell>
                  <TableCell>Referencia</TableCell>
                  <TableCell>Fecha</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {resource.data.data.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <strong>{actions[row.action] || 'Operación administrativa'}</strong>
                      {row.detail?.title && <small>{row.detail.title}</small>}
                    </TableCell>
                    <TableCell>{row.actor || 'Sistema'}</TableCell>
                    <TableCell>#{row.entity_id}</TableCell>
                    <TableCell>{dateLabel(row.created_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {resource.data && <Pagination {...resource.data} onPage={setPage} />}
      </section>
    </>
  );
}
