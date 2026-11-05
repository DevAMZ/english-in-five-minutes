DELIMITER $$
CREATE PROCEDURE sp_payment_method_begin(IN p_user INT, IN p_reservation INT, IN p_order VARCHAR(50), IN p_method VARCHAR(20), IN p_installments INT, IN p_points VARCHAR(20))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_schedule INT;
  DECLARE v_locked INT;
  DECLARE v_owner INT;
  DECLARE v_start DATETIME;
  DECLARE v_expiry DATETIME;
  DECLARE v_status VARCHAR(20);
  DECLARE v_price DECIMAL(10,2);
  DECLARE v_payment INT;
  DECLARE v_created BOOLEAN DEFAULT FALSE;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  SELECT schedule_id INTO v_schedule FROM reservations WHERE id = p_reservation;
  START TRANSACTION;
  -- Mismo orden que reservas y confirmaciones: horario, reserva, pago.
  SELECT id, starts_at INTO v_locked, v_start FROM course_schedules WHERE id = v_schedule FOR UPDATE;
  SELECT user_id, status, expires_at, price_snapshot INTO v_owner, v_status, v_expiry, v_price
    FROM reservations WHERE id = p_reservation FOR UPDATE;
  IF v_owner IS NULL OR v_owner <> p_user THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_user AND active = TRUE) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'UNAUTHORIZED'; END IF;
  IF p_order IS NULL OR NOT REGEXP_LIKE(p_order, '^eifm_[a-f0-9]{32}$', 'c') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  SELECT id INTO v_payment FROM payment_orders WHERE reservation_id = p_reservation AND status <> 'failed' ORDER BY id DESC LIMIT 1 FOR UPDATE;
  IF p_method IS NULL OR p_method NOT IN ('card','store','bank_account','alipay') OR p_installments IS NULL OR p_installments NOT IN (1,3,6,9,12,18)
    OR p_points IS NULL OR p_points NOT IN ('NONE','MIXED','ONLY_POINTS') OR (p_installments > 1 AND p_points <> 'NONE') OR (p_method <> 'card' AND (p_installments <> 1 OR p_points <> 'NONE'))
    THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  IF v_payment IS NOT NULL AND EXISTS(SELECT 1 FROM payment_orders WHERE id = v_payment AND (payment_method <> p_method OR installments <> p_installments OR points_mode <> p_points)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PAYMENT_METHOD_LOCKED'; END IF;
  IF v_payment IS NULL THEN
    IF v_status <> 'held' OR v_expiry <= UTC_TIMESTAMP() OR v_start <= UTC_TIMESTAMP() THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PAYMENT_RESERVATION_EXPIRED'; END IF;
    INSERT INTO payment_orders(order_id, reservation_id, user_id, amount, payment_method, installments, points_mode, reference_expires_at)
      VALUES(p_order, p_reservation, p_user, v_price, p_method, p_installments, p_points,
        CASE WHEN p_method IN ('store','bank_account') THEN LEAST(UTC_TIMESTAMP() + INTERVAL 24 HOUR, v_start)
        WHEN p_method = 'alipay' THEN LEAST(v_expiry, v_start) ELSE NULL END);
    SET v_payment = LAST_INSERT_ID();
    SET v_created = TRUE;
    INSERT INTO audit_logs(actor_id, action, entity, entity_id, detail)
      VALUES(p_user, 'payment.started', 'payment_orders', v_payment, JSON_OBJECT('reservation_id', p_reservation));
  END IF;
  SELECT p.*, r.course_title_snapshot, u.first_name, u.last_name, u.email, u.phone, v_created AS created
    FROM payment_orders p INNER JOIN reservations r ON r.id = p.reservation_id INNER JOIN users u ON u.id = p.user_id
    WHERE p.id = v_payment;
  COMMIT;
END$$

DROP PROCEDURE sp_payment_apply$$
CREATE PROCEDURE sp_payment_apply(
  IN p_order VARCHAR(50), IN p_provider VARCHAR(45), IN p_amount DECIMAL(10,2), IN p_currency VARCHAR(3),
  IN p_status VARCHAR(40), IN p_url VARCHAR(1000), IN p_last4 CHAR(4), IN p_brand VARCHAR(30)
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_reservation INT;
  DECLARE v_schedule INT;
  DECLARE v_locked INT;
  DECLARE v_user INT;
  DECLARE v_course INT;
  DECLARE v_original_course INT;
  DECLARE v_capacity INT;
  DECLARE v_start DATETIME;
  DECLARE v_end DATETIME;
  DECLARE v_original_start DATETIME;
  DECLARE v_original_end DATETIME;
  DECLARE v_reservation_status VARCHAR(20);
  DECLARE v_payment_status VARCHAR(20);
  DECLARE v_provider VARCHAR(45);
  DECLARE v_amount DECIMAL(10,2);
  DECLARE v_count INT DEFAULT 0;
  DECLARE v_other INT DEFAULT 0;
  DECLARE v_reason VARCHAR(60) DEFAULT NULL;
  DECLARE v_next VARCHAR(20);
  DECLARE v_id INT;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  SELECT p.reservation_id, r.schedule_id INTO v_reservation, v_schedule FROM payment_orders p
    INNER JOIN reservations r ON r.id = p.reservation_id WHERE p.order_id = p_order;
  START TRANSACTION;
  SELECT id, capacity, starts_at, ends_at, course_id INTO v_locked, v_capacity, v_start, v_end, v_course
    FROM course_schedules WHERE id = v_schedule FOR UPDATE;
  SELECT user_id, status, starts_at_snapshot, ends_at_snapshot, course_id_snapshot INTO v_user, v_reservation_status, v_original_start, v_original_end, v_original_course
    FROM reservations WHERE id = v_reservation FOR UPDATE;
  SELECT id, status, provider_id, amount INTO v_id, v_payment_status, v_provider, v_amount
    FROM payment_orders WHERE order_id = p_order FOR UPDATE;
  IF v_id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  IF p_provider IS NULL OR p_provider = '' OR p_status IS NULL OR p_amount IS NULL OR p_currency IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  IF v_provider IS NOT NULL AND BINARY v_provider <> BINARY p_provider THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PAYMENT_ID_MISMATCH'; END IF;
  SET v_next = v_payment_status;
  -- Los resultados terminales son idempotentes. No se retrocede por eventos repetidos o atrasados.
  IF v_payment_status NOT IN ('paid','review','refunded') AND (v_payment_status <> 'failed' OR p_status = 'completed') THEN
    IF p_amount <> v_amount OR BINARY p_currency <> BINARY 'MXN' THEN
      SET v_next = 'review'; SET v_reason = 'amount_mismatch';
    ELSEIF p_status = 'completed' THEN
      SELECT COUNT(*) INTO v_count FROM reservations WHERE schedule_id = v_schedule AND id <> v_reservation
        AND (status = 'confirmed' OR (status = 'held' AND expires_at > UTC_TIMESTAMP()));
      SELECT COUNT(*) INTO v_other FROM reservations WHERE schedule_id = v_schedule AND user_id = v_user AND id <> v_reservation
        AND (status = 'confirmed' OR (status = 'held' AND expires_at > UTC_TIMESTAMP()));
      IF v_reservation_status = 'cancelled' THEN SET v_reason = 'reservation_cancelled';
      ELSEIF v_start <= UTC_TIMESTAMP() THEN SET v_reason = 'schedule_started';
      ELSEIF v_start <> v_original_start OR v_end <> v_original_end OR v_course <> v_original_course THEN SET v_reason = 'schedule_changed';
      ELSEIF EXISTS(SELECT 1 FROM payment_orders WHERE reservation_id = v_reservation AND id <> v_id AND status <> 'failed') THEN SET v_reason = 'another_payment';
      ELSEIF v_other > 0 THEN SET v_reason = 'another_reservation';
      ELSEIF v_count >= v_capacity THEN SET v_reason = 'no_capacity';
      END IF;
      IF v_reason IS NULL THEN
        UPDATE reservations SET status = 'expired' WHERE schedule_id = v_schedule AND user_id = v_user
          AND id <> v_reservation AND status = 'held' AND expires_at <= UTC_TIMESTAMP();
        UPDATE reservations SET status = 'confirmed' WHERE id = v_reservation;
        SET v_next = 'paid';
      ELSE SET v_next = 'review'; END IF;
    ELSEIF p_status IN ('failed','cancelled','expired') THEN SET v_next = 'failed'; SET v_reason = 'provider_declined';
    ELSEIF p_status IN ('in_progress','charge_pending') THEN SET v_next = 'pending';
    ELSE SET v_next = 'review'; SET v_reason = 'provider_status';
    END IF;
    UPDATE payment_orders SET status = v_next, provider_id = p_provider, provider_status = p_status,
      action_url = IF(v_next = 'pending', p_url, NULL), card_last4 = p_last4, card_brand = p_brand,
      reason = v_reason, paid_at = IF(p_status = 'completed', COALESCE(paid_at, UTC_TIMESTAMP()), paid_at), checked_at = UTC_TIMESTAMP()
      WHERE id = v_id;
    IF v_next <> v_payment_status THEN
      INSERT INTO audit_logs(actor_id, action, entity, entity_id, detail)
        VALUES(NULL, CONCAT('payment.', v_next), 'payment_orders', v_id, JSON_OBJECT('reason', v_reason, 'reservation_id', v_reservation));
    END IF;
  END IF;
  SELECT * FROM payment_details WHERE id = v_id;
  COMMIT;
END$$

DROP PROCEDURE sp_payment_lookup$$
CREATE PROCEDURE sp_payment_lookup(IN p_order VARCHAR(50))
SQL SECURITY DEFINER
BEGIN
  SELECT order_id, provider_id, status, payment_method, installments, points_mode FROM payment_orders WHERE order_id = p_order;
END$$

CREATE PROCEDURE sp_payment_instructions(IN p_order VARCHAR(50), IN p_provider VARCHAR(45), IN p_method VARCHAR(20), IN p_reference VARCHAR(100), IN p_barcode VARCHAR(1000), IN p_clabe VARCHAR(18), IN p_bank VARCHAR(100))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_id INT;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  SELECT id INTO v_id FROM payment_orders WHERE order_id = p_order AND BINARY provider_id = BINARY p_provider AND payment_method = p_method FOR UPDATE;
  IF v_id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PAYMENT_ID_MISMATCH'; END IF;
  IF p_method NOT IN ('store','bank_account','alipay') OR
    (p_reference IS NOT NULL AND NOT REGEXP_LIKE(p_reference, '^[a-zA-Z0-9 -]{1,100}$', 'c')) OR
    (p_clabe IS NOT NULL AND NOT REGEXP_LIKE(p_clabe, '^[0-9]{18}$', 'c')) OR
    (p_barcode IS NOT NULL AND p_barcode NOT LIKE 'https://sandbox-api.openpay.mx/barcode/%')
    THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  UPDATE payment_orders SET payment_reference = COALESCE(payment_reference, p_reference),
    barcode_url = COALESCE(barcode_url, p_barcode), payment_clabe = COALESCE(payment_clabe, p_clabe),
    payment_bank = COALESCE(payment_bank, p_bank) WHERE id = v_id;
  COMMIT;
END$$

CREATE PROCEDURE sp_external_refund_complete(IN p_actor INT, IN p_order VARCHAR(50), IN p_reason VARCHAR(250), IN p_evidence VARCHAR(120))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_schedule INT;
  DECLARE v_reservation INT;
  DECLARE v_payment INT;
  DECLARE v_locked INT;
  DECLARE v_resolution INT DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  SELECT p.id, p.reservation_id, r.schedule_id INTO v_payment, v_reservation, v_schedule
    FROM payment_orders p INNER JOIN reservations r ON r.id = p.reservation_id WHERE p.order_id = p_order;
  START TRANSACTION;
  SELECT id INTO v_locked FROM course_schedules WHERE id = v_schedule FOR UPDATE;
  SELECT id INTO v_locked FROM reservations WHERE id = v_reservation FOR UPDATE;
  SELECT id INTO v_locked FROM payment_orders WHERE id = v_payment FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_actor AND active = TRUE AND role = 'superadmin') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN'; END IF;
  IF v_payment IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  IF p_reason IS NULL OR NOT REGEXP_LIKE(p_reason, '[^[:space:]]') OR p_evidence IS NULL OR CHAR_LENGTH(TRIM(p_evidence)) < 3 OR NOT REGEXP_LIKE(p_evidence, '[^[:space:]]') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  IF EXISTS(SELECT 1 FROM payment_orders WHERE id = v_payment AND payment_method = 'card') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'EXTERNAL_REFUND_METHOD'; END IF;
  SELECT id INTO v_resolution FROM payment_resolutions WHERE payment_id = v_payment FOR UPDATE;
  IF v_resolution IS NOT NULL THEN
    IF NOT EXISTS(SELECT 1 FROM payment_resolutions WHERE id = v_resolution AND kind = 'external_refund' AND BINARY reason = BINARY TRIM(p_reason) AND BINARY evidence_reference = BINARY TRIM(p_evidence)) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RESOLUTION_EXISTS'; END IF;
  ELSE
    IF NOT EXISTS(SELECT 1 FROM payment_orders WHERE id = v_payment AND status = 'review') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PAYMENT_NOT_REVIEW'; END IF;
    IF NOT EXISTS(SELECT 1 FROM payment_orders WHERE id = v_payment AND provider_status = 'completed' AND provider_amount > 0 AND provider_currency IN ('MXN','USD') AND provider_has_refund = FALSE AND verified_at >= UTC_TIMESTAMP() - INTERVAL 1 MINUTE) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PAYMENT_NOT_VERIFIED'; END IF;
    INSERT INTO payment_resolutions(payment_id, kind, status, actor_id, reason, amount, currency, evidence_reference, completed_at)
      SELECT id, 'external_refund', 'completed', p_actor, TRIM(p_reason), provider_amount, provider_currency, TRIM(p_evidence), UTC_TIMESTAMP()
      FROM payment_orders WHERE id = v_payment;
    SET v_resolution = LAST_INSERT_ID();
    UPDATE payment_orders SET status = 'refunded', action_url = NULL WHERE id = v_payment;
    UPDATE reservations SET status = 'cancelled' WHERE id = v_reservation AND status = 'held';
    INSERT INTO audit_logs(actor_id, action, entity, entity_id, detail) VALUES(p_actor, 'refund.external_recorded', 'payment_orders', v_payment, JSON_OBJECT('resolution_id', v_resolution));
  END IF;
  SELECT * FROM payment_details WHERE id = v_payment;
  COMMIT;
END$$
DROP PROCEDURE sp_refund_begin$$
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
  IF EXISTS(SELECT 1 FROM payment_orders WHERE id = v_payment AND payment_method <> 'card') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'CARD_REFUND_ONLY'; END IF;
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

CREATE PROCEDURE sp_payment_points(IN p_order VARCHAR(50), IN p_provider VARCHAR(45), IN p_used INT, IN p_amount DECIMAL(10,2), IN p_caption VARCHAR(1000))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_id INT;
  DECLARE v_amount DECIMAL(10,2);
  DECLARE v_mode VARCHAR(20);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  SELECT id, amount, points_mode INTO v_id, v_amount, v_mode FROM payment_orders WHERE order_id = p_order AND BINARY provider_id = BINARY p_provider AND payment_method = 'card' FOR UPDATE;
  IF v_id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PAYMENT_ID_MISMATCH'; END IF;
  IF p_used IS NULL OR p_used<=0 OR p_amount IS NULL OR p_amount<=0 OR p_amount>v_amount OR v_mode='NONE' OR (v_mode='ONLY_POINTS' AND p_amount<>v_amount) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  UPDATE payment_orders SET points_used=COALESCE(points_used,p_used), points_paid_amount=COALESCE(points_paid_amount,p_amount), points_caption=COALESCE(points_caption,p_caption) WHERE id=v_id;
  COMMIT;
END$$
DELIMITER ;
