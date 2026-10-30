-- Conservar la fecha original incluso si un horario se reprograma tras cancelar o vencer sus apartados.
ALTER TABLE reservations ADD COLUMN starts_at_snapshot DATETIME NULL, ADD COLUMN ends_at_snapshot DATETIME NULL;
UPDATE reservations r INNER JOIN course_schedules s ON s.id = r.schedule_id
  SET r.starts_at_snapshot = s.starts_at, r.ends_at_snapshot = s.ends_at
  WHERE r.starts_at_snapshot IS NULL OR r.ends_at_snapshot IS NULL;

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
    INSERT INTO reservations(schedule_id, user_id, expires_at, price_snapshot, course_title_snapshot, starts_at_snapshot, ends_at_snapshot)
      VALUES(p_schedule, p_user, UTC_TIMESTAMP() + INTERVAL 15 MINUTE, v_price, v_title, v_start, v_end);
    SET v_id = LAST_INSERT_ID();
    INSERT INTO audit_logs(actor_id, action, entity, entity_id, detail)
      VALUES(p_user, 'reservation.held', 'reservations', v_id, JSON_OBJECT('schedule_id', p_schedule));
  END IF;
  SELECT id, schedule_id, status, expires_at, price_snapshot, course_title_snapshot,
    v_reused AS reused, UTC_TIMESTAMP() AS server_now FROM reservations WHERE id = v_id;
  COMMIT;
END$$

DROP PROCEDURE sp_reservations_mine$$
CREATE PROCEDURE sp_reservations_mine(IN p_user INT, IN p_page INT, IN p_limit INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_offset INT;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_user AND active = TRUE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'UNAUTHORIZED';
  END IF;
  IF p_page < 1 OR p_page > 100000 OR p_limit < 1 OR p_limit > 100 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  SET v_offset = (p_page - 1) * p_limit;
  SELECT r.id, r.schedule_id, r.course_title_snapshot, r.price_snapshot, r.expires_at,
    CASE WHEN r.status = 'held' AND r.expires_at <= UTC_TIMESTAMP() THEN 'expired' ELSE r.status END AS status,
    r.starts_at_snapshot AS starts_at, r.ends_at_snapshot AS ends_at, UTC_TIMESTAMP() AS server_now
    FROM reservations r INNER JOIN course_schedules s ON s.id = r.schedule_id
    WHERE r.user_id = p_user ORDER BY r.id DESC LIMIT p_limit OFFSET v_offset;
  SELECT COUNT(*) AS total FROM reservations WHERE user_id = p_user;
END$$

DROP PROCEDURE sp_reservations_admin$$
CREATE PROCEDURE sp_reservations_admin(
  IN p_actor INT, IN p_schedule INT, IN p_status VARCHAR(20), IN p_search VARCHAR(100), IN p_page INT, IN p_limit INT
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_offset INT;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_actor AND active = TRUE AND role IN ('admin','superadmin')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN';
  END IF;
  IF p_page < 1 OR p_page > 100000 OR p_limit < 1 OR p_limit > 100
    OR p_status NOT IN ('','held','confirmed','cancelled','expired') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION';
  END IF;
  SET v_offset = (p_page - 1) * p_limit;
  SELECT r.id, r.schedule_id, r.course_title_snapshot, r.price_snapshot, r.expires_at,
    CASE WHEN r.status = 'held' AND r.expires_at <= UTC_TIMESTAMP() THEN 'expired' ELSE r.status END AS status,
    r.starts_at_snapshot AS starts_at, r.ends_at_snapshot AS ends_at, CONCAT(u.first_name, ' ', u.last_name) AS student_name, u.email,
    UTC_TIMESTAMP() AS server_now
    FROM reservations r INNER JOIN course_schedules s ON s.id = r.schedule_id INNER JOIN users u ON u.id = r.user_id
    WHERE (p_schedule IS NULL OR r.schedule_id = p_schedule)
      AND (p_search = '' OR LOCATE(p_search, CONCAT(u.first_name, ' ', u.last_name, ' ', u.email, ' ', r.course_title_snapshot)) > 0)
      AND (p_status = '' OR (CASE WHEN r.status = 'held' AND r.expires_at <= UTC_TIMESTAMP() THEN 'expired' ELSE r.status END) = p_status)
    ORDER BY r.id DESC LIMIT p_limit OFFSET v_offset;
  SELECT COUNT(*) AS total FROM reservations r INNER JOIN users u ON u.id = r.user_id
    WHERE (p_schedule IS NULL OR r.schedule_id = p_schedule)
      AND (p_search = '' OR LOCATE(p_search, CONCAT(u.first_name, ' ', u.last_name, ' ', u.email, ' ', r.course_title_snapshot)) > 0)
      AND (p_status = '' OR (CASE WHEN r.status = 'held' AND r.expires_at <= UTC_TIMESTAMP() THEN 'expired' ELSE r.status END) = p_status);
END$$
DELIMITER ;

UPDATE reservations r INNER JOIN course_schedules s ON s.id = r.schedule_id
  SET r.starts_at_snapshot = s.starts_at, r.ends_at_snapshot = s.ends_at
  WHERE r.starts_at_snapshot IS NULL OR r.ends_at_snapshot IS NULL;
ALTER TABLE reservations MODIFY COLUMN starts_at_snapshot DATETIME NOT NULL, MODIFY COLUMN ends_at_snapshot DATETIME NOT NULL;
