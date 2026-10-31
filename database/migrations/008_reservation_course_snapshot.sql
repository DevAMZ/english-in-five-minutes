-- Actualizar la creación de apartados para conservar el identificador original del curso.
DELIMITER $$
DROP PROCEDURE sp_reservation_hold$$
CREATE PROCEDURE sp_reservation_hold(IN p_user INT, IN p_schedule INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_schedule INT;
  DECLARE v_course INT;
  DECLARE v_capacity INT;
  DECLARE v_start DATETIME;
  DECLARE v_end DATETIME;
  DECLARE v_status VARCHAR(20);
  DECLARE v_price DECIMAL(10,2);
  DECLARE v_title VARCHAR(120);
  DECLARE v_id INT;
  DECLARE v_existing_status VARCHAR(20);
  DECLARE v_occupied INT DEFAULT 0;
  DECLARE v_reused BOOLEAN DEFAULT FALSE;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  -- Todas las escrituras de reservas usan este mismo bloqueo y orden.
  SELECT id, course_id, capacity, starts_at, ends_at, status INTO v_schedule, v_course, v_capacity, v_start, v_end, v_status
    FROM course_schedules WHERE id = p_schedule FOR UPDATE;
  IF v_schedule IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_user AND active = TRUE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'UNAUTHORIZED';
  END IF;
  UPDATE reservations SET status = 'expired' WHERE schedule_id = p_schedule AND user_id = p_user
    AND status = 'held' AND expires_at <= UTC_TIMESTAMP();
  SELECT id, status INTO v_id, v_existing_status FROM reservations
    WHERE schedule_id = p_schedule AND user_id = p_user AND status IN ('held','confirmed') LIMIT 1;
  IF v_existing_status = 'confirmed' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ALREADY_ENROLLED'; END IF;
  IF v_id IS NOT NULL THEN
    SET v_reused = TRUE;
  ELSE
    IF v_status <> 'active' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SCHEDULE_INACTIVE'; END IF;
    IF v_start <= UTC_TIMESTAMP() THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SCHEDULE_PAST'; END IF;
    SELECT price, title INTO v_price, v_title FROM courses WHERE id = v_course AND status = 'published';
    IF v_price IS NULL OR v_price <= 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'COURSE_UNAVAILABLE'; END IF;
    SELECT COUNT(*) INTO v_occupied FROM reservations WHERE schedule_id = p_schedule
      AND (status = 'confirmed' OR (status = 'held' AND expires_at > UTC_TIMESTAMP()));
    IF v_occupied >= v_capacity THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NO_SEATS'; END IF;
    INSERT INTO reservations(schedule_id, user_id, expires_at, price_snapshot, course_title_snapshot, starts_at_snapshot, ends_at_snapshot, course_id_snapshot)
      VALUES(p_schedule, p_user, UTC_TIMESTAMP() + INTERVAL 15 MINUTE, v_price, v_title, v_start, v_end, v_course);
    SET v_id = LAST_INSERT_ID();
    INSERT INTO audit_logs(actor_id, action, entity, entity_id, detail)
      VALUES(p_user, 'reservation.held', 'reservations', v_id, JSON_OBJECT('schedule_id', p_schedule));
  END IF;
  SELECT id, schedule_id, status, expires_at, price_snapshot, course_title_snapshot,
    v_reused AS reused, UTC_TIMESTAMP() AS server_now FROM reservations WHERE id = v_id;
  COMMIT;
END$$

DELIMITER ;
