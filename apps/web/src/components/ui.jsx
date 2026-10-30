import { ArrowLeft, ArrowRight, LoaderCircle, TriangleAlert, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useEffect, useRef } from 'react';

export function Brand({ light = false }) {
  return (
    <Link
      to="/"
      className={`brand ${light ? 'brand-light' : ''}`}
      aria-label="English in Five Minutes, inicio"
    >
      <span className="brand-icon">
        5<span>′</span>
      </span>
      <span>
        English in
        <br />
        <strong>
          Five Minutes<span className="brand-dot">.</span>
        </strong>
      </span>
    </Link>
  );
}
export function Button({
  children,
  loading = false,
  variant = 'primary',
  className = '',
  ...props
}) {
  return (
    <button
      className={`button button-${variant} ${className}`}
      {...props}
      disabled={loading || props.disabled}
    >
      {loading && <LoaderCircle size={18} className="spin" />}
      {children}
    </button>
  );
}
export function Field({ label, name, error, hint, ...props }) {
  return (
    <label className="field" htmlFor={name}>
      <span>{label}</span>
      <input
        id={name}
        name={name}
        aria-invalid={!!error}
        aria-describedby={error || hint ? `${name}-hint` : undefined}
        {...props}
      />
      {(error || hint) && (
        <small id={`${name}-hint`} className={error ? 'field-error' : ''}>
          {error || hint}
        </small>
      )}
    </label>
  );
}
export function Notice({ children, success = false }) {
  return (
    <div
      className={`notice ${success ? 'notice-success' : ''}`}
      role={success ? 'status' : 'alert'}
    >
      {!success && <TriangleAlert size={18} />}
      <span>{children}</span>
    </div>
  );
}
export function ResourceState({ loading, error, retry, empty }) {
  if (loading)
    return (
      <div className="resource-state" role="status">
        <LoaderCircle size={24} className="spin" />
        <span>Cargando…</span>
      </div>
    );
  if (error)
    return (
      <div className="resource-state">
        <Notice>{error.message}</Notice>
        {retry && (
          <Button variant="secondary" onClick={retry}>
            Volver a intentar
          </Button>
        )}
      </div>
    );
  if (empty) return <div className="resource-state">Todavía no hay registros para mostrar.</div>;
  return null;
}
export function Pagination({ page, limit, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="pagination">
      <span>
        {total} {total === 1 ? 'registro' : 'registros'} · Página {page} de {pages}
      </span>
      <div>
        <button
          type="button"
          aria-label="Página anterior"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ArrowLeft size={16} />
        </button>
        <button
          aria-label="Página siguiente"
          type="button"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}
export function Modal({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusable = () => [
      ...ref.current.querySelectorAll(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]',
      ),
    ];
    focusable()[0]?.focus();
    const keydown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
      if (event.key === 'Tab') {
        const nodes = focusable(),
          first = nodes[0],
          last = nodes.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', keydown);
    return () => {
      document.body.style.overflow = oldOverflow;
      document.removeEventListener('keydown', keydown);
      previous?.focus();
    };
  }, []);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        className="modal"
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <h2 id="modal-title">{title}</h2>
          <button aria-label="Cerrar" className="icon-button" onClick={onClose}>
            <X size={22} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
export const currency = (value) =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(value));
export const roleLabel = (role) =>
  ({ student: 'Alumno', admin: 'Administrador', superadmin: 'Superadministrador' })[role] || role;
export const levelLabel = (level) =>
  ({ beginner: 'Principiante', intermediate: 'Intermedio', advanced: 'Avanzado' })[level] || level;
export const dateLabel = (value) =>
  value
    ? new Date(`${value.replace(' ', 'T')}Z`).toLocaleDateString('es-MX', {
        timeZone: 'America/Mexico_City',
      })
    : '—';
