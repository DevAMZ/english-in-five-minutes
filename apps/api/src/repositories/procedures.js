// Nombres y número de parámetros controlados por el código, nunca por HTTP.
export const procedures = Object.freeze({
  sp_document_actor: 3,
  sp_certificate_course: 2,
  sp_certificate_issue: 5,
  sp_certificate_get: 2,
  sp_certificate_verify: 1,
  sp_certificates_admin: 5,
  sp_certificate_revoke: 3,
  sp_certificate_access_revoke: 2,
  sp_receipt_get: 2,
  sp_document_mail_begin: 4,
  sp_document_mail_finish: 3,
  sp_assessment_validate: 1,
  sp_assessment_admin_get: 2,
  sp_assessment_save: 6,
  sp_assessment_summary: 4,
  sp_assessment_start: 2,
  sp_assessment_attempt_get: 2,
  sp_assessment_submit: 3,
  sp_payment_method_begin: 6,
  sp_payment_instructions: 7,
  sp_payment_points: 5,
  sp_external_refund_complete: 4,
  sp_learning_authorize: 3,
  sp_learning_mine: 4,
  sp_learning_summary: 3,
  sp_learning_modules: 7,
  sp_learning_lessons: 7,
  sp_learning_lesson_get: 3,
  sp_learning_module_save: 6,
  sp_learning_lesson_save: 8,
  sp_learning_progress_save: 3,
  sp_health: 0,
  sp_auth_find: 1,
  sp_auth_limits: 2,
  sp_auth_failure: 2,
  sp_request_limit: 3,
  sp_auth_signup: 5,
  sp_auth_session_create: 3,
  sp_auth_session_get: 1,
  sp_auth_session_delete: 1,
  sp_auth_reset_start: 2,
  sp_auth_reset_finish: 2,
  sp_google_challenge_start: 6,
  sp_google_challenge_get: 2,
  sp_google_account_state: 2,
  sp_google_signin: 7,
  sp_google_link: 6,
  sp_google_status: 1,
  sp_google_request_limit: 1,
  sp_user_profile: 4,
  sp_users_list: 4,
  sp_user_access: 4,
  sp_courses_list: 5,
  sp_course_get: 1,
  sp_course_save: 9,
  sp_dashboard: 1,
  sp_audit_list: 3,
  sp_schedule_save: 7,
  sp_schedules_admin: 5,
  sp_schedules_public: 3,
  sp_reservation_hold: 2,
  sp_reservation_cancel: 2,
  sp_reservations_mine: 3,
  sp_reservations_admin: 6,
  sp_payment_checkout: 2,
  sp_payment_begin: 3,
  sp_payment_get: 2,
  sp_payment_lookup: 1,
  sp_payment_note: 3,
  sp_payment_apply: 8,
  sp_payments_mine: 3,
  sp_payments_admin: 5,
  sp_openpay_verification_save: 1,
  sp_openpay_verification_get: 1,
  sp_payment_verify: 6,
  sp_payment_reassign: 4,
  sp_refund_begin: 3,
  sp_refund_note: 2,
  sp_refund_apply: 5,
  sp_resolution_schedules: 4,
});

export async function executeProcedure(pool, name, params = []) {
  if (
    !Object.hasOwn(procedures, name) ||
    !Array.isArray(params) ||
    params.length !== procedures[name]
  ) {
    throw new TypeError('Procedimiento o parámetros no permitidos.');
  }
  const placeholders = params.map(() => '?').join(', ');
  const [sets] = await pool.execute(`CALL ${name}(${placeholders})`, params);
  // Un CALL sin SELECT devuelve ResultSetHeader, no una lista de resultados.
  return Array.isArray(sets) ? sets.filter(Array.isArray) : [];
}

export const call = (ctx, name, params = []) => ctx.call('db.procedure', { name, params });
export const first = (sets) => sets[0]?.[0] || null;
export const paginated = (sets, page, limit) => ({
  data: sets[0] || [],
  total: Number(sets[1]?.[0]?.total || 0),
  page,
  limit,
});
