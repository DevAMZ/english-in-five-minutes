import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Field, Notice, Form } from '../../components/ui';
import { api } from '../../services/api';
import { prepareGoogleLogin } from '../../services/google-login';
let googleScript;
function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!googleScript)
    googleScript = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      const timer = setTimeout(() => failed(), 15000);
      const failed = () => {
        clearTimeout(timer);
        script.remove();
        googleScript = null;
        reject(
          new Error('No se pudo cargar Google. Puedes volver a intentarlo o usar tu contraseña.'),
        );
      };
      script.onerror = failed;
      script.onload = () => {
        clearTimeout(timer);
        if (window.google?.accounts?.id) resolve(window.google.accounts.id);
        else failed();
      };
      document.head.appendChild(script);
    });
  return googleScript;
}
function GoogleButton({ challenge, onCredential, onError, disabled }) {
  const container = useRef(null);
  const callbacks = useRef({
    onCredential,
    onError,
  });
  callbacks.current = {
    onCredential,
    onError,
  };
  useEffect(() => {
    let active = true;
    const node = container.current;
    loadGoogle()
      .then((google) => {
        if (!active) return;
        google.initialize({
          client_id: challenge.clientId,
          nonce: challenge.nonce,
          ux_mode: 'popup',
          auto_select: false,
          button_auto_select: false,
          use_fedcm_for_button: true,
          callback: (response) => {
            if (active) callbacks.current.onCredential(response.credential);
          },
        });
        google.renderButton(node, {
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'pill',
          locale: 'es',
          width: Math.min(400, node.clientWidth || 300),
        });
      })
      .catch((error) => {
        if (active) callbacks.current.onError(error);
      });
    return () => {
      active = false;
      node?.replaceChildren();
    };
  }, [challenge]);
  return (
    <div
      className={`google-button${disabled ? ' google-button-disabled' : ''}`}
      inert={disabled || undefined}
      aria-busy={disabled}
      ref={container}
    />
  );
}
export function GoogleLogin({ onSuccess, onBusy, disabled = false }) {
  const [enabled, setEnabled] = useState(false),
    [challenge, setChallenge] = useState(null),
    [credential, setCredential] = useState(''),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false);
  const running = useRef(false);
  useEffect(() => {
    onBusy?.(busy);
  }, [busy, onBusy]);
  async function prepare(signal) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    setCredential('');
    setChallenge(null);
    try {
      const challenge = await prepareGoogleLogin();
      if (!signal?.aborted) setChallenge(challenge);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    api('/auth/google/config', {
      signal: controller.signal,
    })
      .then(async (result) => {
        if (controller.signal.aborted || !result.enabled) return;
        setEnabled(true);
        await prepare(controller.signal);
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setError(error);
      });
    return () => controller.abort();
  }, []);
  async function authenticate(value, profile = {}) {
    if (running.current || disabled) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await api('/auth/google/login', {
        method: 'POST',
        body: {
          credential: value,
          ...profile,
        },
      });
      setCredential('');
      onSuccess(result.user);
    } catch (error) {
      if (error.type === 'GOOGLE_PROFILE_REQUIRED') setCredential(value);
      else {
        setCredential('');
        setChallenge(null);
      }
      setError(error);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  if (!enabled) return null;
  return (
    <div className="google-access">
      {error && <Notice>{error.message}</Notice>}
      {challenge && !credential && (
        <GoogleButton
          challenge={challenge}
          onCredential={authenticate}
          onError={setError}
          disabled={busy || disabled}
        />
      )}
      {credential && (
        <Form
          className="stack-form google-profile"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            authenticate(credential, {
              firstName: fields.get('googleFirstName'),
              lastName: fields.get('googleLastName'),
            });
          }}
        >
          <Field
            name="googleFirstName"
            label="Nombre"
            autoComplete="given-name"
            required
            minLength={2}
            maxLength={100}
            error={error?.fields?.firstName}
          />
          <Field
            name="googleLastName"
            label="Apellidos"
            autoComplete="family-name"
            required
            minLength={2}
            maxLength={100}
            error={error?.fields?.lastName}
          />
          <Button type="submit" loading={busy} disabled={disabled}>
            Completar mi registro con Google
          </Button>
        </Form>
      )}
      {error && !credential && (
        <Button
          variant="secondary"
          disabled={busy || disabled}
          onClick={() => prepare().catch(setError)}
        >
          Volver a preparar el acceso con Google
        </Button>
      )}
      {busy && <p role="status">Verificando tu cuenta…</p>}
      <div className="auth-divider">
        <span>o utiliza tu correo y contraseña</span>
      </div>
    </div>
  );
}
export function GoogleAccount() {
  const [status, setStatus] = useState(null),
    [challenge, setChallenge] = useState(null),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const running = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    api('/auth/google/config', {
      signal: controller.signal,
    })
      .then(async (config) => {
        if (!config.enabled || controller.signal.aborted) return;
        const result = await api('/auth/google/status', {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setStatus(result);
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setError(error);
      });
    return () => controller.abort();
  }, []);
  async function prepare(event) {
    event.preventDefault();
    if (running.current) return;
    const form = event.currentTarget;
    const password = new FormData(form).get('googlePassword');
    running.current = true;
    setBusy(true);
    setError(null);
    setChallenge(null);
    try {
      setChallenge(
        await api('/auth/google/challenge', {
          method: 'POST',
          body: {
            purpose: 'link',
            password,
          },
        }),
      );
      form.reset();
    } catch (error) {
      setError(error);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  async function link(credential) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await api('/auth/google/link', {
        method: 'POST',
        body: {
          credential,
        },
      });
      setStatus({
        ...status,
        linked: true,
      });
      setMessage(result.message);
    } catch (error) {
      setError(error);
    } finally {
      setChallenge(null);
      running.current = false;
      setBusy(false);
    }
  }
  if (!status) return error ? <Notice>{error.message}</Notice> : null;
  return (
    <section className="panel google-account" aria-label="Acceso con Google">
      <h2>Acceso con Google</h2>
      {error && <Notice>{error.message}</Notice>}
      {message && <Notice success>{message}</Notice>}
      {status.linked ? (
        <p>
          Tu cuenta está vinculada a Google. Puedes utilizar el botón de Google para iniciar sesión.
        </p>
      ) : (
        <>
          <p>
            Confirma tu contraseña actual y selecciona la cuenta de Google con el mismo correo de tu
            perfil. Conservarás tus cursos, reservas y permisos.
          </p>
          {!challenge && (
            <Form className="stack-form" onSubmit={prepare}>
              <Field
                name="googlePassword"
                label="Contraseña actual"
                type="password"
                autoComplete="current-password"
                required
                maxLength={256}
              />
              <Button type="submit" loading={busy}>
                Preparar la vinculación con Google
              </Button>
            </Form>
          )}
          {challenge && (
            <GoogleButton
              challenge={challenge}
              onCredential={link}
              onError={setError}
              disabled={busy}
            />
          )}
          {challenge && (
            <Button variant="secondary" disabled={busy} onClick={() => setChallenge(null)}>
              Cancelar vinculación
            </Button>
          )}
        </>
      )}
      {!status.hasPassword && (
        <p>
          También puedes{' '}
          <Link to="/recuperar-contrasena">establecer una contraseña por correo</Link> para disponer
          de ambos métodos de acceso.
        </p>
      )}
    </section>
  );
}
