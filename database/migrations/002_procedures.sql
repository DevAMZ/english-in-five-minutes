DELIMITER $$

CREATE PROCEDURE sp_connection_configure()
SQL SECURITY DEFINER
BEGIN
  SET time_zone = '+00:00';
END$$

CREATE PROCEDURE sp_health()
SQL SECURITY DEFINER
BEGIN
  SELECT 1 AS healthy;
END$$

CREATE PROCEDURE sp_auth_find(IN p_email VARCHAR(254))
SQL SECURITY DEFINER
BEGIN
  SELECT id, first_name, last_name, email, password_hash, role, active
  FROM users WHERE email = p_email LIMIT 1;
END$$

CREATE PROCEDURE sp_auth_limits(IN p_account CHAR(64), IN p_ip CHAR(64))
SQL SECURITY DEFINER
BEGIN
  SELECT GREATEST(
    (SELECT COUNT(*) FROM auth_failures WHERE scope_hash = p_account AND created_at > UTC_TIMESTAMP() - INTERVAL 15 MINUTE),
    (SELECT COUNT(*) FROM auth_failures WHERE scope_hash = p_ip AND created_at > UTC_TIMESTAMP() - INTERVAL 15 MINUTE)
  ) AS failures;
END$$

CREATE PROCEDURE sp_auth_failure(IN p_account CHAR(64), IN p_ip CHAR(64))
SQL SECURITY DEFINER
BEGIN
  INSERT INTO auth_failures(scope_hash) VALUES (p_account), (p_ip);
  DELETE FROM auth_failures WHERE created_at < UTC_TIMESTAMP() - INTERVAL 1 DAY LIMIT 100;
END$$

CREATE PROCEDURE sp_request_limit(IN p_scope CHAR(64), IN p_limit INT, IN p_seconds INT)
SQL SECURITY DEFINER
BEGIN
  INSERT INTO request_limits(scope_hash, hits, window_start) VALUES(p_scope, 1, UTC_TIMESTAMP())
  ON DUPLICATE KEY UPDATE
    hits = IF(window_start <= UTC_TIMESTAMP() - INTERVAL p_seconds SECOND, 1, hits + 1),
    window_start = IF(window_start <= UTC_TIMESTAMP() - INTERVAL p_seconds SECOND, UTC_TIMESTAMP(), window_start);
  SELECT hits <= p_limit AS allowed FROM request_limits WHERE scope_hash = p_scope;
END$$

CREATE PROCEDURE sp_auth_signup(
  IN p_first VARCHAR(100), IN p_last VARCHAR(100), IN p_email VARCHAR(254),
  IN p_phone VARCHAR(25), IN p_password VARCHAR(100)
)
SQL SECURITY DEFINER
BEGIN
  IF CHAR_LENGTH(TRIM(p_first)) < 2 OR CHAR_LENGTH(TRIM(p_last)) < 2 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION';
  END IF;
  INSERT INTO users(first_name, last_name, email, phone, password_hash, role)
  VALUES(p_first, p_last, p_email, p_phone, p_password, 'student');
  SELECT LAST_INSERT_ID() AS id;
END$$

CREATE PROCEDURE sp_auth_session_create(IN p_user INT, IN p_token CHAR(64), IN p_verified_hash VARCHAR(100))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_lock INT;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  SELECT id INTO v_lock FROM users WHERE id = p_user FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_user AND active = TRUE AND BINARY password_hash = BINARY p_verified_hash) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'UNAUTHORIZED';
  END IF;
  INSERT INTO sessions(user_id, token_hash, expires_at) VALUES(p_user, p_token, UTC_TIMESTAMP() + INTERVAL 8 HOUR);
  UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = p_user;
  SELECT id, first_name, last_name, email, phone, role, created_at FROM users WHERE id = p_user;
  COMMIT;
END$$

CREATE PROCEDURE sp_auth_session_get(IN p_token CHAR(64))
SQL SECURITY DEFINER
BEGIN
  SELECT u.id, u.first_name, u.last_name, u.email, u.phone, u.role, u.created_at
  FROM sessions s INNER JOIN users u ON u.id = s.user_id
  WHERE s.token_hash = p_token AND s.expires_at > UTC_TIMESTAMP() AND u.active = TRUE LIMIT 1;
END$$

CREATE PROCEDURE sp_auth_session_delete(IN p_token CHAR(64))
SQL SECURITY DEFINER
BEGIN
  DELETE FROM sessions WHERE token_hash = p_token;
END$$

CREATE PROCEDURE sp_auth_reset_start(IN p_email VARCHAR(254), IN p_token CHAR(64))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_user INT;
  DECLARE v_lock INT;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  SELECT id INTO v_user FROM users WHERE email = p_email AND active = TRUE LIMIT 1;
  IF v_user IS NOT NULL THEN
    SELECT id INTO v_lock FROM users WHERE id = v_user FOR UPDATE;
    UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE user_id = v_user AND used_at IS NULL;
    INSERT INTO password_resets(user_id, token_hash, expires_at)
      VALUES(v_user, p_token, UTC_TIMESTAMP() + INTERVAL 20 MINUTE);
    SELECT id, first_name, email FROM users WHERE id = v_user;
  ELSE
    SELECT id, first_name, email FROM users WHERE FALSE;
  END IF;
  COMMIT;
END$$

CREATE PROCEDURE sp_auth_reset_finish(IN p_token CHAR(64), IN p_password VARCHAR(100))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_user INT;
  DECLARE v_reset INT;
  DECLARE v_lock INT;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  SELECT user_id INTO v_user FROM password_resets
    WHERE token_hash = p_token AND used_at IS NULL AND expires_at > UTC_TIMESTAMP() LIMIT 1;
  IF v_user IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RESET_INVALID'; END IF;
  SELECT id INTO v_lock FROM users WHERE id = v_user FOR UPDATE;
  SELECT id INTO v_reset FROM password_resets
    WHERE token_hash = p_token AND used_at IS NULL AND expires_at > UTC_TIMESTAMP() FOR UPDATE;
  IF v_reset IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'RESET_INVALID'; END IF;
  UPDATE users SET password_hash = p_password WHERE id = v_user AND active = TRUE;
  UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE user_id = v_user AND used_at IS NULL;
  DELETE FROM sessions WHERE user_id = v_user;
  INSERT INTO audit_logs(actor_id, action, entity, entity_id) VALUES(v_user, 'password.reset', 'users', v_user);
  COMMIT;
END$$

CREATE PROCEDURE sp_user_profile(IN p_user INT, IN p_first VARCHAR(100), IN p_last VARCHAR(100), IN p_phone VARCHAR(25))
SQL SECURITY DEFINER
BEGIN
  UPDATE users SET first_name = p_first, last_name = p_last, phone = p_phone WHERE id = p_user AND active = TRUE;
  SELECT id, first_name, last_name, email, phone, role, created_at FROM users WHERE id = p_user;
END$$

CREATE PROCEDURE sp_users_list(IN p_actor INT, IN p_search VARCHAR(100), IN p_page INT, IN p_limit INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_offset INT;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_actor AND role = 'superadmin' AND active = TRUE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN';
  END IF;
  IF p_page < 1 OR p_page > 100000 OR p_limit < 1 OR p_limit > 100 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION';
  END IF;
  SET v_offset = (p_page - 1) * p_limit;
  SELECT id, first_name, last_name, email, role, active, created_at FROM users
  WHERE p_search = '' OR LOCATE(p_search, CONCAT(first_name, ' ', last_name, ' ', email)) > 0
  ORDER BY id DESC LIMIT p_limit OFFSET v_offset;
  SELECT COUNT(*) AS total FROM users
  WHERE p_search = '' OR LOCATE(p_search, CONCAT(first_name, ' ', last_name, ' ', email)) > 0;
END$$

CREATE PROCEDURE sp_user_access(IN p_actor INT, IN p_user INT, IN p_role VARCHAR(20), IN p_active BOOLEAN)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_lock VARCHAR(40);
  DECLARE v_old_role VARCHAR(20);
  DECLARE v_old_active BOOLEAN;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  SELECT name INTO v_lock FROM app_locks WHERE name = 'superadmin' FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_actor AND role = 'superadmin' AND active = TRUE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN';
  END IF;
  IF p_role NOT IN ('superadmin', 'admin', 'student') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION';
  END IF;
  SELECT role, active INTO v_old_role, v_old_active FROM users WHERE id = p_user FOR UPDATE;
  IF v_old_role IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  IF v_old_role = 'superadmin' AND v_old_active = TRUE AND (p_role <> 'superadmin' OR p_active = FALSE)
    AND (SELECT COUNT(*) FROM users WHERE role = 'superadmin' AND active = TRUE) <= 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LAST_SUPERADMIN';
  END IF;
  UPDATE users SET role = p_role, active = p_active WHERE id = p_user;
  DELETE FROM sessions WHERE user_id = p_user;
  INSERT INTO audit_logs(actor_id, action, entity, entity_id, detail)
    VALUES(p_actor, 'user.access_changed', 'users', p_user, JSON_OBJECT('role', p_role, 'active', p_active));
  COMMIT;
END$$

CREATE PROCEDURE sp_courses_list(IN p_public BOOLEAN, IN p_actor INT, IN p_search VARCHAR(100), IN p_page INT, IN p_limit INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_offset INT;
  IF p_public = FALSE AND NOT EXISTS(SELECT 1 FROM users WHERE id = p_actor AND role IN ('admin','superadmin') AND active = TRUE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN';
  END IF;
  IF p_page < 1 OR p_page > 100000 OR p_limit < 1 OR p_limit > 100 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION';
  END IF;
  SET v_offset = (p_page - 1) * p_limit;
  SELECT id, slug, title, summary, description, price, level, status, created_at FROM courses
  WHERE (p_public = FALSE OR status = 'published') AND (p_search = '' OR LOCATE(p_search, title) > 0)
  ORDER BY id DESC LIMIT p_limit OFFSET v_offset;
  SELECT COUNT(*) AS total FROM courses
  WHERE (p_public = FALSE OR status = 'published') AND (p_search = '' OR LOCATE(p_search, title) > 0);
END$$

CREATE PROCEDURE sp_course_get(IN p_slug VARCHAR(150))
SQL SECURITY DEFINER
BEGIN
  SELECT id, slug, title, summary, description, price, level FROM courses WHERE slug = p_slug AND status = 'published' LIMIT 1;
END$$

CREATE PROCEDURE sp_course_save(
  IN p_actor INT, IN p_id INT, IN p_slug VARCHAR(150), IN p_title VARCHAR(120),
  IN p_summary VARCHAR(250), IN p_description TEXT, IN p_price DECIMAL(10,2), IN p_level VARCHAR(20), IN p_status VARCHAR(20)
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_id INT;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_actor AND role IN ('admin','superadmin') AND active = TRUE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN';
  END IF;
  IF p_status NOT IN ('draft','published','inactive') OR p_level NOT IN ('beginner','intermediate','advanced')
    OR (p_price IS NOT NULL AND p_price <= 0) OR (p_status = 'published' AND
      (CHAR_LENGTH(TRIM(p_title)) < 5 OR CHAR_LENGTH(TRIM(p_summary)) = 0 OR CHAR_LENGTH(TRIM(p_description)) = 0 OR p_price IS NULL)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO courses(slug, title, summary, description, price, level, status, created_by)
      VALUES(p_slug, p_title, p_summary, p_description, p_price, p_level, p_status, p_actor);
    SET v_id = LAST_INSERT_ID();
  ELSE
    IF NOT EXISTS(SELECT 1 FROM courses WHERE id = p_id) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
    UPDATE courses SET slug = p_slug, title = p_title, summary = p_summary, description = p_description,
      price = p_price, level = p_level, status = p_status WHERE id = p_id;
    SET v_id = p_id;
  END IF;
  INSERT INTO audit_logs(actor_id, action, entity, entity_id, detail)
    VALUES(p_actor, 'course.saved', 'courses', v_id, JSON_OBJECT('title', p_title, 'status', p_status));
  SELECT v_id AS id;
  COMMIT;
END$$

CREATE PROCEDURE sp_dashboard(IN p_actor INT)
SQL SECURITY DEFINER
BEGIN
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_actor AND role IN ('admin','superadmin') AND active = TRUE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN';
  END IF;
  SELECT (SELECT COUNT(*) FROM users WHERE role = 'student' AND active = TRUE) AS students,
    (SELECT COUNT(*) FROM courses WHERE status = 'published') AS published_courses,
    (SELECT COUNT(*) FROM courses WHERE status = 'draft') AS draft_courses,
    (SELECT COUNT(*) FROM users WHERE role IN ('admin','superadmin') AND active = TRUE) AS administrators;
END$$

CREATE PROCEDURE sp_audit_list(IN p_actor INT, IN p_page INT, IN p_limit INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_offset INT;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_actor AND role = 'superadmin' AND active = TRUE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN';
  END IF;
  IF p_page < 1 OR p_page > 100000 OR p_limit < 1 OR p_limit > 100 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION';
  END IF;
  SET v_offset = (p_page - 1) * p_limit;
  SELECT a.id, a.action, a.entity, a.entity_id, a.detail, a.created_at, CONCAT(u.first_name, ' ', u.last_name) AS actor
    FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT p_limit OFFSET v_offset;
  SELECT COUNT(*) AS total FROM audit_logs;
END$$

DELIMITER ;
