import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, BookOpen, LogOut, UserRound } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api } from '../../services/api';
import { Button, Field, Notice, roleLabel, Form, ActionLink } from '../../components/ui';
import MyReservations from '../booking/MyReservations';
import { MyPayments } from '../payments/Payments';
import { GoogleAccount } from '../auth/GoogleAccess';
import { MyCourses } from '../learning/Learning';
export default function ProfilePage() {
  const { user, setUser, logout } = useAuth();
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [error, setError] = useState(null);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setMessage('');
    try {
      const result = await api('/profile', {
        method: 'PATCH',
        body: Object.fromEntries(new FormData(event.currentTarget)),
      });
      setUser(result.user);
      setMessage('Tu perfil se actualizó correctamente.');
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="container section-space">
      <span className="eyebrow">MI ESPACIO</span>
      <div className="section-heading">
        <div>
          <h1>Hola, {user.first_name}.</h1>
          <p>Tu siguiente capítulo empieza contigo.</p>
        </div>
        <Button variant="secondary" onClick={() => logout().catch(setError)}>
          <LogOut size={17} />
          Cerrar sesión
        </Button>
      </div>
      <div className="profile-grid">
        <div className="panel">
          <h2>
            <UserRound size={23} />
            Mi perfil
          </h2>
          <span className="pill">{roleLabel(user.role)}</span>
          {error && <Notice>{error.message}</Notice>}
          {message && <Notice success>{message}</Notice>}
          <Form className="stack-form" onSubmit={submit}>
            <div className="form-row">
              <Field
                label="Nombre"
                name="firstName"
                defaultValue={user.first_name}
                minLength={2}
                maxLength={100}
                required
                error={error?.fields?.firstName}
              />
              <Field
                label="Apellidos"
                name="lastName"
                defaultValue={user.last_name}
                minLength={2}
                maxLength={100}
                required
                error={error?.fields?.lastName}
              />
            </div>
            <Field label="Correo electrónico" name="email" value={user.email} disabled />
            <Field
              label="Teléfono (opcional)"
              name="phone"
              defaultValue={user.phone || ''}
              type="tel"
              maxLength={25}
              error={error?.fields?.phone}
            />
            <Button loading={busy} type="submit">
              Guardar cambios
            </Button>
          </Form>
        </div>
        <aside className="profile-next">
          <BookOpen size={36} />
          <h2>
            ¿Qué quieres
            <br />
            lograr después?
          </h2>
          <p>Explora el catálogo y encuentra un curso que conecte con tu siguiente objetivo.</p>
          <ActionLink to="/cursos" className="button button-primary">
            Encontrar mi curso
            <ArrowUpRight size={18} />
          </ActionLink>
          {user.role !== 'student' && (
            <Link to="/admin" className="text-link">
              Ir al panel administrativo <ArrowUpRight size={17} />
            </Link>
          )}
        </aside>
      </div>
      <GoogleAccount />
      <MyCourses embedded />
      <MyReservations />
      <MyPayments />
    </section>
  );
}
