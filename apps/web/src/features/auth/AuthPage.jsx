import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Check, LockKeyhole, Sparkles } from 'lucide-react';
import { Brand, Button, Field, Notice, Form } from '../../components/ui';
import { api } from '../../services/api';
import { useAuth } from './AuthContext';
import { GoogleLogin } from './GoogleAccess';
const settings = {
  login: ['Qué gusto verte de nuevo.', 'Tu siguiente paso está esperándote.', 'Iniciar sesión'],
  signup: [
    'Tu próximo capítulo empieza aquí.',
    'Crea tu cuenta y empieza a construir tu ruta.',
    'Crear mi cuenta',
  ],
  forgot: [
    'Volvamos a conectar.',
    'Escribe tu correo y te ayudaremos a recuperar el acceso.',
    'Enviar enlace de recuperación',
  ],
  reset: [
    'Un nuevo comienzo.',
    'Elige una contraseña para volver a tu espacio.',
    'Guardar nueva contraseña',
  ],
};
export default function AuthPage({ mode }) {
  const { user, login, loading, setUser } = useAuth(),
    navigate = useNavigate(),
    location = useLocation();
  const [busy, setBusy] = useState(false),
    [googleBusy, setGoogleBusy] = useState(false),
    [error, setError] = useState(null),
    [success, setSuccess] = useState('');
  const [token] = useState(() => location.hash.slice(1));
  const [title, subtitle, submit] = settings[mode];
  useEffect(() => {
    if (mode === 'reset' && location.hash) window.history.replaceState(null, '', location.pathname);
  }, [mode, location.hash, location.pathname]);
  if (!loading && user && ['login', 'signup'].includes(mode))
    return <Navigate to={user.role === 'student' ? '/mi-cuenta' : '/admin'} replace />;
  async function onSubmit(event) {
    event.preventDefault();
    if (busy || googleBusy) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (['signup', 'reset'].includes(mode)) {
      if (data.password !== data.confirmPassword) {
        setError({
          message: 'Las contraseñas no coinciden.',
          fields: {
            confirmPassword: 'Las contraseñas no coinciden.',
          },
        });
        return;
      }
      if (new TextEncoder().encode(data.password).length > 72) {
        setError({
          message: 'La contraseña es demasiado larga. Reduce su longitud.',
        });
        return;
      }
    }
    setBusy(true);
    setError(null);
    setSuccess('');
    try {
      if (mode === 'login') {
        const signedIn = await login(data);
        const target = location.state?.from;
        navigate(
          target?.startsWith('/') && !target.startsWith('//')
            ? target
            : signedIn.role === 'student'
              ? '/mi-cuenta'
              : '/admin',
          {
            replace: true,
          },
        );
      } else {
        const path = {
          signup: '/auth/signup',
          forgot: '/auth/forgot-password',
          reset: '/auth/reset-password',
        }[mode];
        const result = await api(path, {
          method: 'POST',
          body:
            mode === 'reset'
              ? {
                  ...data,
                  token,
                }
              : data,
        });
        setSuccess(result.message);
      }
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <aside className="auth-aside">
        <Brand light />
        <div>
          <span className="eyebrow">ENGLISH IN FIVE MINUTES</span>
          <h2>
            Un pequeño
            <br />
            “hello”.
            <br />
            <em>
              Un gran
              <br />
              comienzo.
            </em>
          </h2>
          <p>
            No necesitas tener todo resuelto.
            <br />
            Solo dar el siguiente paso.
          </p>
        </div>
        <span className="auth-aside-bottom">
          <Sparkles size={17} />
          Haz espacio para lo que viene.
        </span>
        <span className="auth-decor">✳</span>
      </aside>
      <main className="auth-main">
        <Link to="/" className="back-link">
          <ArrowLeft size={17} />
          Volver al inicio
        </Link>
        <div className="auth-form-wrap">
          <span className="auth-lock">
            <LockKeyhole size={24} />
          </span>
          <h1>{title}</h1>
          <p className="auth-subtitle">{subtitle}</p>
          {error && <Notice>{error.message}</Notice>}
          {success && <Notice success>{success}</Notice>}
          {['login', 'signup'].includes(mode) && !success && (
            <GoogleLogin
              disabled={busy}
              onBusy={setGoogleBusy}
              onSuccess={(signedIn) => {
                setUser(signedIn);
                const target = location.state?.from;
                navigate(
                  target?.startsWith('/') && !target.startsWith('//')
                    ? target
                    : signedIn.role === 'student'
                      ? '/mi-cuenta'
                      : '/admin',
                  {
                    replace: true,
                  },
                );
              }}
            />
          )}
          {!success && (
            <Form className="stack-form" onSubmit={onSubmit}>
              {mode === 'signup' && (
                <div className="form-row">
                  <Field
                    label="Nombre"
                    name="firstName"
                    autoComplete="given-name"
                    required
                    minLength={2}
                    maxLength={100}
                    error={error?.fields?.firstName}
                  />
                  <Field
                    label="Apellidos"
                    name="lastName"
                    autoComplete="family-name"
                    required
                    minLength={2}
                    maxLength={100}
                    error={error?.fields?.lastName}
                  />
                </div>
              )}
              {mode !== 'reset' && (
                <Field
                  label="Correo electrónico"
                  name="email"
                  type="email"
                  placeholder="tu@correo.com"
                  autoComplete="email"
                  required
                  maxLength={254}
                  error={error?.fields?.email}
                />
              )}
              {mode !== 'forgot' && (
                <Field
                  label={mode === 'reset' ? 'Nueva contraseña' : 'Contraseña'}
                  name="password"
                  type="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                  minLength={mode === 'login' ? 1 : 12}
                  maxLength={mode === 'login' ? 256 : 72}
                  hint={
                    mode !== 'login'
                      ? 'Utiliza al menos 12 caracteres. Puedes incluir espacios y acentos.'
                      : undefined
                  }
                  error={error?.fields?.password}
                />
              )}
              {['signup', 'reset'].includes(mode) && (
                <Field
                  label="Confirmar contraseña"
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={12}
                  maxLength={72}
                  error={error?.fields?.confirmPassword}
                />
              )}
              {mode === 'login' && (
                <Link className="forgot-link" to="/recuperar-contrasena">
                  ¿Olvidaste tu contraseña?
                </Link>
              )}
              <Button
                type="submit"
                loading={busy}
                disabled={googleBusy || (mode === 'reset' && !/^[a-f0-9]{64}$/.test(token))}
              >
                {submit}
                <ArrowUpRight size={18} />
              </Button>
              {mode === 'reset' && !/^[a-f0-9]{64}$/.test(token) && (
                <Notice>Abre el enlace que recibiste por correo o solicita uno nuevo.</Notice>
              )}
            </Form>
          )}
          <p className="auth-switch">
            {mode === 'login' ? (
              <>
                ¿Es tu primera vez aquí? <Link to="/registro">Crea tu cuenta</Link>
              </>
            ) : mode === 'signup' ? (
              <>
                ¿Ya tienes una cuenta? <Link to="/login">Inicia sesión</Link>
              </>
            ) : (
              <Link to="/login">Volver a iniciar sesión</Link>
            )}
          </p>
          {mode === 'reset' && (
            <p className="auth-switch">
              <Link to="/recuperar-contrasena">Solicitar otro enlace</Link>
            </p>
          )}
          <p className="auth-security">
            <Check size={15} />
            Tu siguiente paso, en un espacio seguro.
          </p>
        </div>
        <span className="auth-copyright">
          © {new Date().getFullYear()} English in Five Minutes.
        </span>
      </main>
    </div>
  );
}
