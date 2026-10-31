DELIMITER $$
CREATE PROCEDURE sp_payment_verify(
  IN p_order VARCHAR(50), IN p_provider VARCHAR(45), IN p_amount DECIMAL(10,2),
  IN p_currency CHAR(3), IN p_status VARCHAR(40), IN p_refund BOOLEAN
)
SQL SECURITY DEFINER
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 OR p_currency IS NULL OR p_currency NOT IN ('MXN','USD')
    OR p_status IS NULL OR p_refund IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  UPDATE payment_orders SET provider_amount = p_amount, provider_currency = p_currency,
    provider_status = p_status, provider_has_refund = provider_has_refund OR p_refund, verified_at = UTC_TIMESTAMP()
    WHERE order_id = p_order AND BINARY provider_id = BINARY p_provider;
  IF ROW_COUNT() = 0 AND NOT EXISTS(SELECT 1 FROM payment_orders WHERE order_id = p_order AND BINARY provider_id = BINARY p_provider) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PAYMENT_ID_MISMATCH';
  END IF;
END$$

CREATE PROCEDURE sp_payment_reassign(IN p_actor INT, IN p_order VARCHAR(50), IN p_target INT, IN p_reason VARCHAR(250))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_old_schedule INT;
  DECLARE v_reservation INT;
  DECLARE v_locked INT;
  DECLARE v_payment INT;
  DECLARE v_user INT;
  DECLARE v_course INT;
  DECLARE v_course_target INT;
  DECLARE v_capacity INT;
  DECLARE v_start DATETIME;
  DECLARE v_end DATETIME;
  DECLARE v_status VARCHAR(20);
  DECLARE v_payment_status VARCHAR(20);
  DECLARE v_amount DECIMAL(10,2);
  DECLARE v_title VARCHAR(120);
  DECLARE v_resolution INT;
  DECLARE v_kind VARCHAR(20);
  DECLARE v_target_saved INT;
  DECLARE v_reason VARCHAR(250);
  DECLARE v_occupied INT;
  DECLARE v_new_reservation INT;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  SELECT p.reservation_id, r.schedule_id INTO v_reservation, v_old_schedule FROM payment_orders p
    INNER JOIN reservations r ON r.id = p.reservation_id WHERE p.order_id = p_order;
  START TRANSACTION;
  -- Siempre bloquear ambos horarios en orden ascendente; después reserva, pago y resolución.
  SELECT id INTO v_locked FROM course_schedules WHERE id = LEAST(v_old_schedule, p_target) FOR UPDATE;
  SELECT id INTO v_locked FROM course_schedules WHERE id = GREATEST(v_old_schedule, p_target) FOR UPDATE;
  SELECT user_id, course_id_snapshot, price_snapshot, course_title_snapshot INTO v_user, v_course, v_amount, v_title
    FROM reservations WHERE id = v_reservation FOR UPDATE;
  SELECT id, status INTO v_payment, v_payment_status FROM payment_orders WHERE order_id = p_order FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_actor AND active = TRUE AND role IN ('admin','superadmin')) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN'; END IF;
  IF v_payment IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  IF p_reason IS NULL OR NOT REGEXP_LIKE(p_reason, '[^[:space:]]') OR p_target IS NULL OR p_target < 1 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  SELECT x.id, x.kind, t.schedule_id, x.reason INTO v_resolution, v_kind, v_target_saved, v_reason
    FROM payment_resolutions x LEFT JOIN reservations t ON t.id = x.target_reservation_id WHERE x.payment_id = v_payment;
  IF v_resolution IS NOT NULL THEN
    IF v_kind <> 'reassign' OR v_target_saved <> p_target OR BINARY v_reason <> BINARY TRIM(p_reason) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RESOLUTION_EXISTS'; END IF;
  ELSE
    IF v_payment_status <> 'review' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PAYMENT_NOT_REVIEW'; END IF;
    IF NOT EXISTS(SELECT 1 FROM payment_orders WHERE id = v_payment AND provider_status = 'completed'
      AND provider_has_refund = FALSE AND provider_amount = amount AND BINARY provider_currency = BINARY currency
      AND verified_at >= UTC_TIMESTAMP() - INTERVAL 1 MINUTE) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PAYMENT_NOT_VERIFIED'; END IF;
    IF NOT EXISTS(SELECT 1 FROM users WHERE id = v_user AND active = TRUE) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'UNAUTHORIZED'; END IF;
    SELECT course_id, starts_at, ends_at, capacity, status INTO v_course_target, v_start, v_end, v_capacity, v_status
      FROM course_schedules WHERE id = p_target;
    IF v_course_target IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
    IF p_target = v_old_schedule OR v_course_target <> v_course THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RESOLUTION_COURSE'; END IF;
    IF v_status <> 'active' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SCHEDULE_INACTIVE'; END IF;
    IF v_start <= UTC_TIMESTAMP() THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SCHEDULE_PAST'; END IF;
    IF NOT EXISTS(SELECT 1 FROM courses WHERE id = v_course AND status = 'published') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'COURSE_UNAVAILABLE'; END IF;
    IF EXISTS(SELECT 1 FROM reservations WHERE schedule_id = p_target AND user_id = v_user
      AND (status = 'confirmed' OR (status = 'held' AND expires_at > UTC_TIMESTAMP()))) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'TARGET_ALREADY_RESERVED'; END IF;
    SELECT COUNT(*) INTO v_occupied FROM reservations WHERE schedule_id = p_target
      AND (status = 'confirmed' OR (status = 'held' AND expires_at > UTC_TIMESTAMP()));
    IF v_occupied >= v_capacity THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NO_SEATS'; END IF;
    UPDATE reservations SET status = 'expired' WHERE schedule_id = p_target AND user_id = v_user
      AND status = 'held' AND expires_at <= UTC_TIMESTAMP();
    INSERT INTO reservations(schedule_id, user_id, status, expires_at, price_snapshot, course_title_snapshot,
      starts_at_snapshot, ends_at_snapshot, course_id_snapshot)
      VALUES(p_target, v_user, 'confirmed', UTC_TIMESTAMP(), v_amount, v_title, v_start, v_end, v_course);
    SET v_new_reservation = LAST_INSERT_ID();
    UPDATE reservations SET status = 'cancelled' WHERE id = v_reservation AND status = 'held';
    INSERT INTO payment_resolutions(payment_id, kind, status, actor_id, reason, target_reservation_id, amount, currency, completed_at)
      VALUES(v_payment, 'reassign', 'completed', p_actor, TRIM(p_reason), v_new_reservation, v_amount, 'MXN', UTC_TIMESTAMP());
    UPDATE payment_orders SET status = 'paid', action_url = NULL WHERE id = v_payment;
    INSERT INTO audit_logs(actor_id, action, entity, entity_id, detail) VALUES(p_actor, 'payment.reassigned', 'payment_orders', v_payment,
      JSON_OBJECT('reason', TRIM(p_reason), 'original_reservation_id', v_reservation, 'target_reservation_id', v_new_reservation));
  END IF;
  SELECT * FROM payment_details WHERE id = v_payment;
  COMMIT;
END$$

CREATE PROCEDURE sp_refund_begin(IN p_actor INT, IN p_order VARCHAR(50), IN p_reason VARCHAR(250))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_schedule INT;
  DECLARE v_reservation INT;
  DECLARE v_locked INT;
  DECLARE v_payment INT;
  DECLARE v_status VARCHAR(20);
  DECLARE v_resolution INT;
  DECLARE v_kind VARCHAR(20);
  DECLARE v_reason VARCHAR(250);
  DECLARE v_created BOOLEAN DEFAULT FALSE;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  SELECT p.reservation_id, r.schedule_id INTO v_reservation, v_schedule FROM payment_orders p
    INNER JOIN reservations r ON r.id = p.reservation_id WHERE p.order_id = p_order;
  START TRANSACTION;
  SELECT id INTO v_locked FROM course_schedules WHERE id = v_schedule FOR UPDATE;
  SELECT id INTO v_locked FROM reservations WHERE id = v_reservation FOR UPDATE;
  SELECT id, status INTO v_payment, v_status FROM payment_orders WHERE order_id = p_order FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_actor AND active = TRUE AND role = 'superadmin') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN'; END IF;
  IF v_payment IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  IF p_reason IS NULL OR NOT REGEXP_LIKE(p_reason, '[^[:space:]]') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  SELECT id, kind, reason INTO v_resolution, v_kind, v_reason FROM payment_resolutions WHERE payment_id = v_payment;
  IF v_resolution IS NOT NULL THEN
    IF v_kind <> 'refund' OR BINARY v_reason <> BINARY TRIM(p_reason) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RESOLUTION_EXISTS'; END IF;
  ELSE
    IF v_status <> 'review' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PAYMENT_NOT_REVIEW'; END IF;
    IF NOT EXISTS(SELECT 1 FROM payment_orders WHERE id = v_payment AND provider_status IN ('completed','refunded')
      AND provider_amount > 0 AND provider_currency IS NOT NULL
      AND verified_at >= UTC_TIMESTAMP() - INTERVAL 1 MINUTE) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PAYMENT_NOT_VERIFIED'; END IF;
    INSERT INTO payment_resolutions(payment_id, kind, status, actor_id, reason, amount, currency)
      SELECT id, 'refund', 'processing', p_actor, TRIM(p_reason), provider_amount, provider_currency FROM payment_orders WHERE id = v_payment;
    SET v_created = TRUE;
    INSERT INTO audit_logs(actor_id, action, entity, entity_id, detail) VALUES(p_actor, 'refund.requested', 'payment_orders', v_payment, JSON_OBJECT('reason', TRIM(p_reason)));
  END IF;
  SELECT d.*, v_created AS created FROM payment_details d WHERE id = v_payment;
  COMMIT;
END$$

CREATE PROCEDURE sp_refund_note(IN p_order VARCHAR(50), IN p_note VARCHAR(60))
SQL SECURITY DEFINER
BEGIN
  UPDATE payment_resolutions x INNER JOIN payment_orders p ON p.id = x.payment_id SET x.note = p_note
    WHERE p.order_id = p_order AND x.kind = 'refund' AND x.status = 'processing';
END$$

CREATE PROCEDURE sp_refund_apply(IN p_order VARCHAR(50), IN p_provider VARCHAR(45), IN p_refund VARCHAR(45), IN p_amount DECIMAL(10,2), IN p_currency CHAR(3))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_schedule INT;
  DECLARE v_reservation INT;
  DECLARE v_locked INT;
  DECLARE v_payment INT;
  DECLARE v_resolution INT;
  DECLARE v_status VARCHAR(20);
  DECLARE v_provider VARCHAR(45);
  DECLARE v_refund VARCHAR(45);
  DECLARE v_amount DECIMAL(10,2);
  DECLARE v_currency CHAR(3);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  SELECT p.reservation_id, r.schedule_id INTO v_reservation, v_schedule FROM payment_orders p
    INNER JOIN reservations r ON r.id = p.reservation_id WHERE p.order_id = p_order;
  START TRANSACTION;
  SELECT id INTO v_locked FROM course_schedules WHERE id = v_schedule FOR UPDATE;
  SELECT id INTO v_locked FROM reservations WHERE id = v_reservation FOR UPDATE;
  SELECT id, provider_id INTO v_payment, v_provider FROM payment_orders WHERE order_id = p_order FOR UPDATE;
  IF v_payment IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  IF p_provider IS NULL OR BINARY v_provider <> BINARY p_provider OR p_refund IS NULL OR NOT REGEXP_LIKE(p_refund, '^[a-zA-Z0-9]{1,45}$', 'c') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PAYMENT_ID_MISMATCH'; END IF;
  SELECT id, status, amount, currency, provider_refund_id INTO v_resolution, v_status, v_amount, v_currency, v_refund
    FROM payment_resolutions WHERE payment_id = v_payment AND kind = 'refund' FOR UPDATE;
  IF v_resolution IS NOT NULL THEN
    IF p_amount IS NULL OR p_currency IS NULL OR p_amount <> v_amount OR BINARY p_currency <> BINARY v_currency THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'REFUND_MISMATCH'; END IF;
    IF v_refund IS NOT NULL AND BINARY v_refund <> BINARY p_refund THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PAYMENT_ID_MISMATCH'; END IF;
    IF v_status = 'processing' THEN
      UPDATE payment_resolutions SET status = 'completed', provider_refund_id = p_refund, note = NULL, completed_at = UTC_TIMESTAMP() WHERE id = v_resolution;
      UPDATE payment_orders SET status = 'refunded', provider_has_refund = TRUE, action_url = NULL WHERE id = v_payment;
      UPDATE reservations SET status = 'cancelled' WHERE id = v_reservation AND status = 'held';
      INSERT INTO audit_logs(actor_id, action, entity, entity_id, detail) VALUES(NULL, 'refund.completed', 'payment_orders', v_payment,
        JSON_OBJECT('resolution_id', v_resolution, 'provider_refund_id', p_refund));
    END IF;
  END IF;
  SELECT * FROM payment_details WHERE id = v_payment;
  COMMIT;
END$$

CREATE PROCEDURE sp_resolution_schedules(IN p_actor INT, IN p_order VARCHAR(50), IN p_page INT, IN p_limit INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_course INT;
  DECLARE v_original INT;
  DECLARE v_user INT;
  DECLARE v_offset INT;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_actor AND active = TRUE AND role IN ('admin','superadmin')) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN'; END IF;
  IF p_page IS NULL OR p_limit IS NULL OR p_page < 1 OR p_page > 100000 OR p_limit < 1 OR p_limit > 100 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  SELECT r.course_id_snapshot, r.schedule_id, r.user_id INTO v_course, v_original, v_user FROM payment_orders p
    INNER JOIN reservations r ON r.id = p.reservation_id WHERE p.order_id = p_order;
  IF v_course IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  SET v_offset = (p_page - 1) * p_limit;
  SELECT s.id, s.starts_at, s.ends_at, s.capacity - (SELECT COUNT(*) FROM reservations r WHERE r.schedule_id = s.id
    AND (r.status = 'confirmed' OR (r.status = 'held' AND r.expires_at > UTC_TIMESTAMP()))) AS available
    FROM course_schedules s WHERE s.course_id = v_course AND s.id <> v_original AND s.status = 'active' AND s.starts_at > UTC_TIMESTAMP()
      AND NOT EXISTS(SELECT 1 FROM reservations r WHERE r.schedule_id = s.id AND r.user_id = v_user AND (r.status = 'confirmed' OR (r.status = 'held' AND r.expires_at > UTC_TIMESTAMP())))
      AND s.capacity > (SELECT COUNT(*) FROM reservations r WHERE r.schedule_id = s.id AND (r.status = 'confirmed' OR (r.status = 'held' AND r.expires_at > UTC_TIMESTAMP())))
    ORDER BY s.starts_at, s.id LIMIT p_limit OFFSET v_offset;
  SELECT COUNT(*) AS total FROM course_schedules s WHERE s.course_id = v_course AND s.id <> v_original AND s.status = 'active' AND s.starts_at > UTC_TIMESTAMP()
      AND NOT EXISTS(SELECT 1 FROM reservations r WHERE r.schedule_id = s.id AND r.user_id = v_user AND (r.status = 'confirmed' OR (r.status = 'held' AND r.expires_at > UTC_TIMESTAMP())))
      AND s.capacity > (SELECT COUNT(*) FROM reservations r WHERE r.schedule_id = s.id AND (r.status = 'confirmed' OR (r.status = 'held' AND r.expires_at > UTC_TIMESTAMP())));
END$$
DELIMITER ;
