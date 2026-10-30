DELIMITER $$

CREATE PROCEDURE sp_schedule_save(
  IN p_actor INT, IN p_id INT, IN p_course INT, IN p_start DATETIME,
  IN p_end DATETIME, IN p_capacity INT, IN p_status VARCHAR(20)
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_id INT;
  DECLARE v_course INT;
  DECLARE v_start DATETIME;
  DECLARE v_end DATETIME;
  DECLARE v_occupied INT DEFAULT 0;
  DECLARE EXIT HANDLER FOR 1062 BEGIN
    ROLLBACK;
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SCHEDULE_DUPLICATE';
  END;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  IF p_id IS NOT NULL THEN
    -- Primera lectura dentro de la transacción: bloqueo antes de crear un snapshot.
    SELECT id, course_id, starts_at, ends_at INTO v_id, v_course, v_start, v_end
      FROM course_schedules WHERE id = p_id FOR UPDATE;
    IF v_id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  END IF;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_actor AND active = TRUE AND role IN ('admin','superadmin')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN';
  END IF;
  IF p_course IS NULL OR p_start IS NULL OR p_end IS NULL OR p_capacity IS NULL
    OR p_capacity < 1 OR p_end <= p_start OR p_status IS NULL OR p_status NOT IN ('active','inactive') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM courses WHERE id = p_course) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'COURSE_UNAVAILABLE';
  END IF;
  IF p_id IS NULL THEN
    IF p_start <= UTC_TIMESTAMP() THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SCHEDULE_PAST'; END IF;
    INSERT INTO course_schedules(course_id, starts_at, ends_at, capacity, status, created_by)
      VALUES(p_course, p_start, p_end, p_capacity, p_status, p_actor);
    SET v_id = LAST_INSERT_ID();
  ELSE
    SELECT COUNT(*) INTO v_occupied FROM reservations WHERE schedule_id = v_id
      AND (status = 'confirmed' OR (status = 'held' AND expires_at > UTC_TIMESTAMP()));
    IF p_capacity < v_occupied THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'CAPACITY_TOO_SMALL'; END IF;
    IF (p_course <> v_course OR p_start <> v_start OR p_end <> v_end) THEN
      IF v_occupied > 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SCHEDULE_COMMITTED'; END IF;
      IF p_start <= UTC_TIMESTAMP() THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SCHEDULE_PAST'; END IF;
    END IF;
    UPDATE course_schedules SET course_id = p_course, starts_at = p_start, ends_at = p_end,
      capacity = p_capacity, status = p_status WHERE id = v_id;
  END IF;
  INSERT INTO audit_logs(actor_id, action, entity, entity_id, detail)
    VALUES(p_actor, 'schedule.saved', 'course_schedules', v_id,
      JSON_OBJECT('course_id', p_course, 'capacity', p_capacity, 'status', p_status));
  SELECT v_id AS id;
  COMMIT;
END$$

CREATE PROCEDURE sp_schedules_admin(IN p_actor INT, IN p_course INT, IN p_search VARCHAR(100), IN p_page INT, IN p_limit INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_offset INT;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_actor AND active = TRUE AND role IN ('admin','superadmin')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN';
  END IF;
  IF p_page < 1 OR p_page > 100000 OR p_limit < 1 OR p_limit > 100 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  SET v_offset = (p_page - 1) * p_limit;
  SELECT page_rows.*, GREATEST(capacity - occupied, 0) AS available, UTC_TIMESTAMP() AS server_now FROM (
    SELECT s.id, s.course_id, c.title AS course_title, s.starts_at, s.ends_at, s.capacity, s.status,
      (SELECT COUNT(*) FROM reservations r WHERE r.schedule_id = s.id AND
        (r.status = 'confirmed' OR (r.status = 'held' AND r.expires_at > UTC_TIMESTAMP()))) AS occupied
    FROM course_schedules s INNER JOIN courses c ON c.id = s.course_id
    WHERE (p_course IS NULL OR s.course_id = p_course) AND (p_search = '' OR LOCATE(p_search, c.title) > 0)
    ORDER BY s.starts_at, s.id LIMIT p_limit OFFSET v_offset
  ) page_rows;
  SELECT COUNT(*) AS total FROM course_schedules s INNER JOIN courses c ON c.id = s.course_id
    WHERE (p_course IS NULL OR s.course_id = p_course) AND (p_search = '' OR LOCATE(p_search, c.title) > 0);
END$$

CREATE PROCEDURE sp_schedules_public(IN p_slug VARCHAR(150), IN p_page INT, IN p_limit INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_offset INT;
  IF p_page < 1 OR p_page > 100000 OR p_limit < 1 OR p_limit > 100 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  SET v_offset = (p_page - 1) * p_limit;
  SELECT page_rows.*, GREATEST(capacity - occupied, 0) AS available, UTC_TIMESTAMP() AS server_now FROM (
    SELECT s.id, s.starts_at, s.ends_at, s.capacity,
      (SELECT COUNT(*) FROM reservations r WHERE r.schedule_id = s.id AND
        (r.status = 'confirmed' OR (r.status = 'held' AND r.expires_at > UTC_TIMESTAMP()))) AS occupied
    FROM course_schedules s INNER JOIN courses c ON c.id = s.course_id
    WHERE c.slug = p_slug AND c.status = 'published' AND s.status = 'active' AND s.starts_at > UTC_TIMESTAMP()
    ORDER BY s.starts_at, s.id LIMIT p_limit OFFSET v_offset
  ) page_rows;
  SELECT COUNT(*) AS total FROM course_schedules s INNER JOIN courses c ON c.id = s.course_id
    WHERE c.slug = p_slug AND c.status = 'published' AND s.status = 'active' AND s.starts_at > UTC_TIMESTAMP();
END$$

CREATE PROCEDURE sp_reservation_hold(IN p_user INT, IN p_schedule INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_schedule INT;
  DECLARE v_course INT;
  DECLARE v_capacity INT;
  DECLARE v_start DATETIME;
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
  SELECT id, course_id, capacity, starts_at, status INTO v_schedule, v_course, v_capacity, v_start, v_status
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
    INSERT INTO reservations(schedule_id, user_id, expires_at, price_snapshot, course_title_snapshot)
      VALUES(p_schedule, p_user, UTC_TIMESTAMP() + INTERVAL 15 MINUTE, v_price, v_title);
    SET v_id = LAST_INSERT_ID();
    INSERT INTO audit_logs(actor_id, action, entity, entity_id, detail)
      VALUES(p_user, 'reservation.held', 'reservations', v_id, JSON_OBJECT('schedule_id', p_schedule));
  END IF;
  SELECT id, schedule_id, status, expires_at, price_snapshot, course_title_snapshot,
    v_reused AS reused, UTC_TIMESTAMP() AS server_now FROM reservations WHERE id = v_id;
  COMMIT;
END$$

CREATE PROCEDURE sp_reservation_cancel(IN p_user INT, IN p_id INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_schedule INT;
  DECLARE v_lock INT;
  DECLARE v_reservation INT;
  DECLARE v_status VARCHAR(20);
  DECLARE v_expires DATETIME;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  -- Consulta fuera de la transacción: no crea un snapshot anterior al bloqueo.
  SELECT schedule_id INTO v_schedule FROM reservations WHERE id = p_id AND user_id = p_user;
  IF v_schedule IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  START TRANSACTION;
  SELECT id INTO v_lock FROM course_schedules WHERE id = v_schedule FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_user AND active = TRUE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'UNAUTHORIZED';
  END IF;
  SELECT id, status, expires_at INTO v_reservation, v_status, v_expires
    FROM reservations WHERE id = p_id AND user_id = p_user FOR UPDATE;
  IF v_reservation IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  IF v_status <> 'held' OR v_expires <= UTC_TIMESTAMP() THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RESERVATION_NOT_ACTIVE';
  END IF;
  UPDATE reservations SET status = 'cancelled' WHERE id = p_id;
  INSERT INTO audit_logs(actor_id, action, entity, entity_id)
    VALUES(p_user, 'reservation.cancelled', 'reservations', p_id);
  COMMIT;
END$$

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
    s.starts_at, s.ends_at, UTC_TIMESTAMP() AS server_now
    FROM reservations r INNER JOIN course_schedules s ON s.id = r.schedule_id
    WHERE r.user_id = p_user ORDER BY r.id DESC LIMIT p_limit OFFSET v_offset;
  SELECT COUNT(*) AS total FROM reservations WHERE user_id = p_user;
END$$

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
    s.starts_at, s.ends_at, CONCAT(u.first_name, ' ', u.last_name) AS student_name, u.email,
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
