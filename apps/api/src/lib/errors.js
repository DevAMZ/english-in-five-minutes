import { Errors } from 'moleculer';

export function fail(message, status = 400, type = 'VALIDATION_ERROR', fields) {
  return new Errors.MoleculerClientError(message, status, type, fields ? { fields } : undefined);
}

export function databaseError(error) {
  const messages = {
    FORBIDDEN: [403, 'No tienes permiso para realizar esta acción.'],
    UNAUTHORIZED: [401, 'Inicia sesión para continuar.'],
    NOT_FOUND: [404, 'No se encontró el registro solicitado.'],
    VALIDATION: [422, 'Revisa los datos del formulario.'],
    RESET_INVALID: [400, 'El enlace venció o ya fue utilizado. Solicita uno nuevo.'],
    LAST_SUPERADMIN: [409, 'Debe existir al menos un superadministrador activo.'],
  };
  const known = messages[error.sqlMessage];
  if (known) return fail(known[1], known[0], error.sqlMessage);
  if (error.code === 'ER_DUP_ENTRY')
    return fail('Ya existe un registro con esos datos.', 409, 'DUPLICATE');
  return fail(
    'El servicio no está disponible en este momento. Inténtalo de nuevo más tarde.',
    503,
    'DATABASE_UNAVAILABLE',
  );
}
