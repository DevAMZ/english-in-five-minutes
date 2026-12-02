import { Errors } from 'moleculer';

export function fail(message, status = 400, type = 'VALIDATION_ERROR', fields) {
  return new Errors.MoleculerClientError(message, status, type, fields ? { fields } : undefined);
}

export function databaseError(error) {
  const messages = {
    CERTIFICATE_NAME: [
      422,
      'Completa tu nombre y apellidos en el perfil antes de emitir la constancia.',
    ],
    CERTIFICATE_REQUIREMENTS: [
      409,
      'Completa todas las lecciones publicadas y aprueba la evaluación con al menos 80 %.',
    ],
    CERTIFICATE_REVOKED: [409, 'La constancia no está vigente. Consulta su estado.'],
    RECEIPT_UNAVAILABLE: [
      409,
      'El comprobante requiere un pago confirmado y sin devolución confirmada.',
    ],
    DOCUMENT_UNAVAILABLE: [
      409,
      'El documento no está disponible para su envío. Consulta su estado.',
    ],
    DOCUMENT_REQUEST_CONFLICT: [409, 'La solicitud de envío corresponde a otro documento.'],
    DOCUMENT_MAIL_LIMIT: [
      429,
      'Ya solicitaste tres envíos de este documento hoy. Puedes descargar el PDF.',
    ],
    DOCUMENT_MAIL_COOLDOWN: [
      429,
      'Espera cinco minutos entre solicitudes de envío de este documento.',
    ],
    ASSESSMENT_CHANGED: [409, 'Otra persona modificó la evaluación. Recarga antes de guardar.'],
    ASSESSMENT_LIMIT: [409, 'Ya utilizaste los tres intentos de esta evaluación.'],
    ASSESSMENT_UNAVAILABLE: [409, 'La evaluación todavía no está publicada.'],
    ASSESSMENT_LOCKED: [
      409,
      'Completa todas las lecciones publicadas para desbloquear la evaluación.',
    ],
    ASSESSMENT_ANSWERS: [422, 'Responde cada pregunta una sola vez y elige una opción válida.'],
    PAYMENT_METHOD_LOCKED: [
      409,
      'Ya existe un intento pendiente con otro método o plazo. Consulta ese pago antes de cambiarlo.',
    ],
    EXTERNAL_REFUND_METHOD: [409, 'Los cargos con tarjeta se devuelven mediante Openpay.'],
    CARD_REFUND_ONLY: [
      409,
      'Este método requiere una devolución externa confirmada por administración.',
    ],
    LEARNING_ACCESS_REQUIRED: [
      403,
      'Necesitas una inscripción confirmada con pago validado para acceder a este curso.',
    ],
    LEARNING_CONTENT_REQUIRED: [
      422,
      'Para publicar la lección, añade contenido de al menos 20 caracteres o un video válido.',
    ],
    LEARNING_POSITION_DUPLICATE: [
      409,
      'Ya existe ese orden en el curso o módulo. Elige una posición diferente.',
    ],
    LEARNING_PARENT_MISMATCH: [409, 'El contenido pertenece a otro curso o módulo.'],
    FORBIDDEN: [403, 'No tienes permiso para realizar esta acción.'],
    UNAUTHORIZED: [401, 'Inicia sesión para continuar.'],
    NOT_FOUND: [404, 'No se encontró el registro solicitado.'],
    VALIDATION: [422, 'Revisa los datos del formulario.'],
    RESET_INVALID: [400, 'El enlace venció o ya fue utilizado. Solicita uno nuevo.'],
    GOOGLE_CHALLENGE_INVALID: [
      400,
      'El intento de acceso con Google venció o ya fue utilizado. Inicia otro.',
    ],
    GOOGLE_LINK_REQUIRED: [
      409,
      'Inicia sesión con tu contraseña y vincula Google desde Mi cuenta.',
    ],
    GOOGLE_EMAIL_MISMATCH: [
      409,
      'Selecciona la cuenta de Google con el mismo correo de tu perfil.',
    ],
    GOOGLE_ALREADY_LINKED: [409, 'La cuenta de Google o tu perfil ya tienen una vinculación.'],
    LAST_SUPERADMIN: [409, 'Debe existir al menos un superadministrador activo.'],
    SCHEDULE_DUPLICATE: [409, 'Ya existe ese horario para el curso. Edita el horario existente.'],
    SCHEDULE_PAST: [409, 'El horario debe comenzar en una fecha futura.'],
    SCHEDULE_INACTIVE: [409, 'Este horario ya no está disponible para nuevas reservas.'],
    COURSE_UNAVAILABLE: [409, 'El curso no está disponible para esta operación.'],
    NO_SEATS: [409, 'Ya no hay lugares disponibles en este horario. Elige otro.'],
    CAPACITY_TOO_SMALL: [409, 'El cupo no puede ser menor que los lugares comprometidos.'],
    SCHEDULE_COMMITTED: [
      409,
      'No se pueden cambiar el curso ni las fechas mientras haya apartados vigentes o inscripciones.',
    ],
    ALREADY_ENROLLED: [409, 'Ya tienes una inscripción confirmada para este horario.'],
    RESERVATION_NOT_ACTIVE: [409, 'El apartado venció o ya no está disponible para cancelarse.'],
    PAYMENT_RESERVATION_EXPIRED: [
      409,
      'El apartado venció. Reserva un lugar nuevamente antes de pagar.',
    ],
    PAYMENT_ID_MISMATCH: [
      409,
      'El identificador del cargo no coincide. Solicita una revisión administrativa.',
    ],
    PAYMENT_NOT_REVIEW: [409, 'Solo se pueden resolver pagos que estén en revisión.'],
    PAYMENT_NOT_VERIFIED: [
      409,
      'Verifica el cargo con Openpay antes de resolverlo. La reasignación exige que el importe y la moneda coincidan y que no haya devoluciones.',
    ],
    RESOLUTION_EXISTS: [
      409,
      'Este pago ya tiene una resolución registrada. Consulta su historial.',
    ],
    RESOLUTION_COURSE: [409, 'Elige otro horario del mismo curso que se reservó originalmente.'],
    TARGET_ALREADY_RESERVED: [
      409,
      'El alumno ya tiene una reserva vigente o inscripción en ese horario.',
    ],
    REFUND_MISMATCH: [
      409,
      'La devolución de Openpay no coincide con el importe total solicitado. Requiere seguimiento.',
    ],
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
