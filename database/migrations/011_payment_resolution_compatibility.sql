-- Mantener los estados finales y habilitar el filtro de devoluciones.
DELIMITER $$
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
    ELSEIF p_status IN ('failed','cancelled') THEN SET v_next = 'failed'; SET v_reason = 'provider_declined';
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

DROP PROCEDURE sp_payments_admin$$
CREATE PROCEDURE sp_payments_admin(IN p_actor INT, IN p_status VARCHAR(20), IN p_search VARCHAR(100), IN p_page INT, IN p_limit INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_offset INT;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_actor AND active = TRUE AND role IN ('admin','superadmin')) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN'; END IF;
  IF p_page IS NULL OR p_page < 1 OR p_page > 100000 OR p_limit IS NULL OR p_limit < 1 OR p_limit > 100
    OR p_status IS NULL OR p_status NOT IN ('','processing','pending','paid','failed','review','refunded') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  SET v_offset = (p_page - 1) * p_limit;
  SELECT * FROM payment_details WHERE (p_status = '' OR status = p_status)
    AND (p_search = '' OR LOCATE(p_search, CONCAT(order_id, ' ', student_name, ' ', email, ' ', course_title_snapshot)) > 0)
    ORDER BY id DESC LIMIT p_limit OFFSET v_offset;
  SELECT COUNT(*) AS total FROM payment_details WHERE (p_status = '' OR status = p_status)
    AND (p_search = '' OR LOCATE(p_search, CONCAT(order_id, ' ', student_name, ' ', email, ' ', course_title_snapshot)) > 0);
END$$
DELIMITER ;
