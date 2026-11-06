import { ArrowLeft, ArrowRight, LoaderCircle, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Children, createContext, lazy, Suspense, useContext, useId, useState } from 'react';
import {
  Alert,
  Button as MuiButton,
  Checkbox as MuiCheckbox,
  CircularProgress,
  Dialog,
  FormControl,
  FormHelperText,
  IconButton,
  InputLabel,
  MenuItem,
  Radio as MuiRadio,
  Select,
  TextField,
} from '@mui/material';
const DateField = lazy(() => import('./DateField'));
import { readFormFields, validateFields } from './form-validation';
export { Table, TableHead, TableBody, TableRow, TableCell } from '@mui/material';

const FormErrors = createContext({ errors: {}, clearError() {} });
export function Form({ children, onSubmit, onChange, ref, ...props }) {
  const [errors, setErrors] = useState({});
  const clearError = (name) =>
    setErrors((previous) => {
      if (!previous[name]) return previous;
      const next = { ...previous };
      delete next[name];
      return next;
    });
  return (
    <FormErrors.Provider value={{ errors, clearError }}>
      <form
        {...props}
        ref={ref}
        noValidate
        onChange={(event) => {
          const name = event.target.name;
          if (name) clearError(name);
          onChange?.(event);
        }}
        onSubmit={(event) => {
          event.preventDefault();
          const next = validateFields(readFormFields(event.currentTarget));
          setErrors(next);
          if (Object.keys(next).length) {
            const control = event.currentTarget.elements.namedItem(Object.keys(next)[0]);
            if (control?.type === 'hidden') {
              event.currentTarget
                .querySelector(`[data-field-name="${Object.keys(next)[0]}"] [role="spinbutton"]`)
                ?.focus();
            } else if (control?.getAttribute('aria-hidden') === 'true') {
              control.parentElement.querySelector('[role="combobox"]')?.focus();
            } else (control?.focus ? control : control?.[0])?.focus();
            return;
          }
          onSubmit?.(event);
        }}
      >
        {Object.keys(errors).length > 0 && (
          <Alert severity="error" className="form-validation-summary">
            Revisa los campos señalados para continuar.
          </Alert>
        )}
        {children}
      </form>
    </FormErrors.Provider>
  );
}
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
  type = 'submit',
  ...props
}) {
  return (
    <MuiButton
      {...props}
      type={type}
      variant={variant === 'secondary' ? 'outlined' : 'contained'}
      color={variant === 'lime' ? 'secondary' : 'primary'}
      className={`button button-${variant} ${className}`}
      disabled={loading || props.disabled}
    >
      {loading && <CircularProgress size={18} color="inherit" />}
      {children}
    </MuiButton>
  );
}
export function ActionLink({ className = '', children, ...props }) {
  return (
    <MuiButton
      component={Link}
      variant={className.includes('button-secondary') ? 'outlined' : 'contained'}
      color={className.includes('button-lime') ? 'secondary' : 'primary'}
      className={className}
      {...props}
    >
      {children}
    </MuiButton>
  );
}
export function Field({ label, name, error, hint, type = 'text', className = '', ...props }) {
  const { errors, clearError } = useContext(FormErrors);
  const id = useId();
  if (type === 'datetime-local')
    return (
      <Suspense fallback={<div role="status">Cargando calendario…</div>}>
        <DateField
          label={label}
          name={name}
          error={error || errors[name]}
          hint={hint}
          {...props}
          onChange={(event) => {
            clearError(name);
            props.onChange?.(event);
          }}
        />
      </Suspense>
    );
  const {
    minLength,
    maxLength,
    min,
    max,
    step,
    pattern,
    title,
    inputMode,
    onChange,
    onPaste,
    onKeyDown,
    onInput,
    autoComplete,
    rows,
    multiline,
    ...rest
  } = props;
  const message = error || errors[name];
  return (
    <TextField
      {...rest}
      id={props.id || `${name || 'field'}-${id}`}
      name={name}
      label={label}
      type={type}
      className={`field ${className}`}
      multiline={multiline}
      rows={rows}
      error={!!message}
      helperText={message || hint}
      autoComplete={autoComplete}
      slotProps={{
        // Formatters and autofill may update the native value before MUI detects it.
        inputLabel: { shrink: true },
        htmlInput: {
          minLength,
          maxLength,
          min,
          max,
          step,
          pattern,
          title,
          inputMode,
          onChange: (event) => {
            clearError(name);
            onChange?.(event);
          },
          onPaste,
          onKeyDown,
          onInput,
          'aria-label': props['aria-label'],
        },
      }}
    />
  );
}
function menuItems(children) {
  return Children.map(children, (child) => {
    if (!child || typeof child !== 'object') return child;
    if (child.type === 'option') return <MenuItem {...child.props} />;
    if (child.props.children) return menuItems(child.props.children);
    return child;
  });
}
export function SelectField({
  label,
  name,
  error,
  hint,
  children,
  className = '',
  required,
  onChange,
  ...props
}) {
  const { errors, clearError } = useContext(FormErrors);
  const id = useId();
  const message = error || errors[name];
  return (
    <FormControl
      fullWidth
      className={`field ${className}`}
      error={!!message}
      disabled={props.disabled}
      required={required}
    >
      <InputLabel id={`${id}-label`}>{label}</InputLabel>
      <Select
        {...props}
        defaultValue={props.value === undefined ? (props.defaultValue ?? '') : undefined}
        name={name}
        labelId={`${id}-label`}
        id={id}
        label={label}
        onChange={(event) => {
          clearError(name);
          onChange?.(event);
        }}
        inputProps={{ 'data-validate': 'true', 'data-required': required ? 'true' : 'false' }}
      >
        {menuItems(children)}
      </Select>
      {(message || hint) && <FormHelperText>{message || hint}</FormHelperText>}
    </FormControl>
  );
}
export function Checkbox({ name = 'confirmation', ...props }) {
  const { errors } = useContext(FormErrors);
  return (
    <span className="checkbox-control">
      <MuiCheckbox
        {...props}
        name={name}
        slotProps={{
          input: {
            'aria-invalid': !!errors[name],
            'aria-describedby': errors[name] ? `${name}-error` : undefined,
          },
        }}
      />
      {errors[name] && (
        <FormHelperText error id={`${name}-error`}>
          {errors[name]}
        </FormHelperText>
      )}
    </span>
  );
}
export function Radio(props) {
  return <MuiRadio {...props} />;
}
export function Notice({ children, success = false }) {
  return (
    <Alert
      severity={success ? 'success' : 'warning'}
      className={`notice ${success ? 'notice-success' : ''}`}
      role={success ? 'status' : 'alert'}
    >
      {children}
    </Alert>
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
        <IconButton
          type="button"
          aria-label="Página anterior"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          <ArrowLeft size={18} />
        </IconButton>
        <IconButton
          type="button"
          aria-label="Página siguiente"
          disabled={page >= pages}
          onClick={() => onPage(page + 1)}
        >
          <ArrowRight size={18} />
        </IconButton>
      </div>
    </div>
  );
}
export function Modal({ title, onClose, children }) {
  const id = useId();
  return (
    <Dialog
      open
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby={id}
      className="app-dialog"
      slotProps={{ paper: { className: 'modal' } }}
    >
      <header>
        <h2 id={id}>{title}</h2>
        <IconButton type="button" aria-label="Cerrar" onClick={onClose}>
          <X size={22} />
        </IconButton>
      </header>
      {children}
    </Dialog>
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
