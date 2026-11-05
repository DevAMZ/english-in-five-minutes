DELIMITER $$

CREATE PROCEDURE sp_learning_authorize(IN p_actor INT, IN p_course INT, IN p_preview BOOLEAN)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_user INT DEFAULT NULL;
  DECLARE v_role VARCHAR(20);
  DECLARE v_payment INT DEFAULT NULL;
  SELECT id, role INTO v_user, v_role FROM users WHERE id = p_actor AND active = TRUE FOR SHARE;
  IF v_user IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'UNAUTHORIZED'; END IF;
  IF p_preview IS NULL OR p_preview NOT IN (0,1) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  IF p_preview AND v_role NOT IN ('admin','superadmin') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FORBIDDEN'; END IF;
  IF NOT EXISTS(SELECT 1 FROM courses WHERE id = p_course) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  IF NOT p_preview THEN
    SELECT payment_id INTO v_payment FROM learning_entitlements
      WHERE user_id = p_actor AND course_id = p_course ORDER BY payment_id LIMIT 1 FOR SHARE;
    IF v_payment IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEARNING_ACCESS_REQUIRED'; END IF;
  END IF;
END$$

CREATE PROCEDURE sp_learning_mine(IN p_actor INT, IN p_search VARCHAR(100), IN p_page INT, IN p_limit INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_offset INT;
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_actor AND active = TRUE) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'UNAUTHORIZED'; END IF;
  IF p_page IS NULL OR p_limit IS NULL OR p_page < 1 OR p_page > 100000 OR p_limit < 1 OR p_limit > 100 OR p_search IS NULL OR CHAR_LENGTH(p_search) > 100 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  SET v_offset = (p_page - 1) * p_limit;
  SELECT c.id, c.slug, c.title, c.summary,
    (SELECT COUNT(*) FROM learning_visible_lessons l WHERE l.course_id = c.id) AS total_lessons,
    (SELECT COUNT(*) FROM learning_progress g INNER JOIN learning_visible_lessons l ON l.id = g.lesson_id
      WHERE g.user_id = p_actor AND g.completed = TRUE AND l.course_id = c.id) AS completed_lessons
  FROM courses c WHERE EXISTS(SELECT 1 FROM learning_entitlements e WHERE e.user_id = p_actor AND e.course_id = c.id)
    AND (p_search = '' OR LOCATE(p_search, c.title) > 0)
  ORDER BY c.id DESC LIMIT p_limit OFFSET v_offset;
  SELECT COUNT(*) AS total FROM courses c WHERE EXISTS(SELECT 1 FROM learning_entitlements e WHERE e.user_id = p_actor AND e.course_id = c.id)
    AND (p_search = '' OR LOCATE(p_search, c.title) > 0);
END$$

CREATE PROCEDURE sp_learning_summary(IN p_actor INT, IN p_course INT, IN p_preview BOOLEAN)
SQL SECURITY DEFINER
BEGIN
  CALL sp_learning_authorize(p_actor, p_course, p_preview);
  SELECT c.id, c.slug, c.title, c.summary, c.description,
    (SELECT COUNT(*) FROM learning_visible_lessons l WHERE l.course_id = c.id) AS total_lessons,
    IF(p_preview, 0, (SELECT COUNT(*) FROM learning_progress g INNER JOIN learning_visible_lessons l ON l.id = g.lesson_id
      WHERE g.user_id = p_actor AND g.completed = TRUE AND l.course_id = c.id)) AS completed_lessons
  FROM courses c WHERE c.id = p_course;
END$$

CREATE PROCEDURE sp_learning_modules(IN p_actor INT, IN p_course INT, IN p_preview BOOLEAN, IN p_search VARCHAR(100), IN p_status VARCHAR(20), IN p_page INT, IN p_limit INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_offset INT;
  CALL sp_learning_authorize(p_actor, p_course, p_preview);
  IF p_page IS NULL OR p_limit IS NULL OR p_page < 1 OR p_page > 100000 OR p_limit < 1 OR p_limit > 100 OR p_search IS NULL OR CHAR_LENGTH(p_search) > 100
    OR p_status IS NULL OR p_status NOT IN ('','draft','published','archived') OR (NOT p_preview AND p_status <> '') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  SET v_offset = (p_page - 1) * p_limit;
  SELECT m.id, m.course_id, m.title, m.position, m.status,
    (SELECT COUNT(*) FROM learning_lessons l WHERE l.module_id = m.id AND (p_preview OR l.status = 'published')) AS total_lessons
  FROM learning_modules m WHERE m.course_id = p_course AND (p_preview OR m.status = 'published')
    AND (p_status = '' OR m.status = p_status) AND (p_search = '' OR LOCATE(p_search, m.title) > 0)
  ORDER BY m.position, m.id LIMIT p_limit OFFSET v_offset;
  SELECT COUNT(*) AS total FROM learning_modules m WHERE m.course_id = p_course AND (p_preview OR m.status = 'published')
    AND (p_status = '' OR m.status = p_status) AND (p_search = '' OR LOCATE(p_search, m.title) > 0);
END$$

CREATE PROCEDURE sp_learning_lessons(IN p_actor INT, IN p_module INT, IN p_preview BOOLEAN, IN p_search VARCHAR(100), IN p_status VARCHAR(20), IN p_page INT, IN p_limit INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_course INT DEFAULT NULL;
  DECLARE v_offset INT;
  SELECT course_id INTO v_course FROM learning_modules WHERE id = p_module;
  IF v_course IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  CALL sp_learning_authorize(p_actor, v_course, p_preview);
  IF NOT p_preview AND NOT EXISTS(SELECT 1 FROM learning_modules WHERE id = p_module AND status = 'published') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  IF p_page IS NULL OR p_limit IS NULL OR p_page < 1 OR p_page > 100000 OR p_limit < 1 OR p_limit > 100 OR p_search IS NULL OR CHAR_LENGTH(p_search) > 100
    OR p_status IS NULL OR p_status NOT IN ('','draft','published','archived') OR (NOT p_preview AND p_status <> '') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  SET v_offset = (p_page - 1) * p_limit;
  SELECT l.id, l.module_id, v_course AS course_id, l.title, l.position, l.status, l.video_url IS NOT NULL AS has_video,
    IF(p_preview, FALSE, COALESCE(g.completed, FALSE)) AS completed
  FROM learning_lessons l LEFT JOIN learning_progress g ON g.lesson_id = l.id AND g.user_id = p_actor
  WHERE l.module_id = p_module AND (p_preview OR l.status = 'published')
    AND (p_status = '' OR l.status = p_status) AND (p_search = '' OR LOCATE(p_search, l.title) > 0)
  ORDER BY l.position, l.id LIMIT p_limit OFFSET v_offset;
  SELECT COUNT(*) AS total FROM learning_lessons l WHERE l.module_id = p_module AND (p_preview OR l.status = 'published')
    AND (p_status = '' OR l.status = p_status) AND (p_search = '' OR LOCATE(p_search, l.title) > 0);
END$$

CREATE PROCEDURE sp_learning_lesson_get(IN p_actor INT, IN p_lesson INT, IN p_preview BOOLEAN)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_course INT DEFAULT NULL;
  SELECT m.course_id INTO v_course FROM learning_lessons l INNER JOIN learning_modules m ON m.id = l.module_id WHERE l.id = p_lesson;
  IF v_course IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  CALL sp_learning_authorize(p_actor, v_course, p_preview);
  IF NOT p_preview AND NOT EXISTS(SELECT 1 FROM learning_visible_lessons WHERE id = p_lesson) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  SELECT l.id, l.module_id, m.course_id, m.title AS module_title, c.title AS course_title,
    l.title, l.position, l.content, l.video_url, l.status,
    IF(p_preview, FALSE, COALESCE(g.completed, FALSE)) AS completed, IF(p_preview, NULL, g.completed_at) AS completed_at
  FROM learning_lessons l INNER JOIN learning_modules m ON m.id = l.module_id INNER JOIN courses c ON c.id = m.course_id
  LEFT JOIN learning_progress g ON g.lesson_id = l.id AND g.user_id = p_actor WHERE l.id = p_lesson;
END$$

CREATE PROCEDURE sp_learning_module_save(IN p_actor INT, IN p_id INT, IN p_course INT, IN p_title VARCHAR(120), IN p_position INT, IN p_status VARCHAR(20))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_course INT DEFAULT NULL;
  DECLARE v_locked INT;
  DECLARE EXIT HANDLER FOR 1062 BEGIN ROLLBACK; SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEARNING_POSITION_DUPLICATE'; END;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  CALL sp_learning_authorize(p_actor, p_course, TRUE);
  SELECT id INTO v_locked FROM courses WHERE id = p_course FOR UPDATE;
  IF p_title IS NULL OR CHAR_LENGTH(TRIM(p_title)) NOT BETWEEN 3 AND 120 OR NOT REGEXP_LIKE(p_title, '[^[:space:]]')
    OR p_position IS NULL OR p_position < 1 OR p_status IS NULL OR p_status NOT IN ('draft','published','archived') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO learning_modules(course_id, title, position, status, created_by) VALUES(p_course, TRIM(p_title), p_position, p_status, p_actor);
    SET p_id = LAST_INSERT_ID();
  ELSE
    SELECT course_id INTO v_course FROM learning_modules WHERE id = p_id FOR UPDATE;
    IF v_course IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
    IF v_course <> p_course THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEARNING_PARENT_MISMATCH'; END IF;
    UPDATE learning_modules SET title = TRIM(p_title), position = p_position, status = p_status WHERE id = p_id;
  END IF;
  INSERT INTO audit_logs(actor_id, action, entity, entity_id, detail) VALUES(p_actor, 'learning.module_saved', 'learning_modules', p_id, JSON_OBJECT('course_id', p_course, 'status', p_status));
  SELECT p_id AS id;
  COMMIT;
END$$

CREATE PROCEDURE sp_learning_lesson_save(IN p_actor INT, IN p_id INT, IN p_module INT, IN p_title VARCHAR(120), IN p_position INT, IN p_content TEXT, IN p_video VARCHAR(1000), IN p_status VARCHAR(20))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_course INT DEFAULT NULL;
  DECLARE v_module INT DEFAULT NULL;
  DECLARE v_locked INT;
  DECLARE EXIT HANDLER FOR 1062 BEGIN ROLLBACK; SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEARNING_POSITION_DUPLICATE'; END;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  SELECT course_id INTO v_course FROM learning_modules WHERE id = p_module;
  IF v_course IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  START TRANSACTION;
  CALL sp_learning_authorize(p_actor, v_course, TRUE);
  SELECT id INTO v_locked FROM courses WHERE id = v_course FOR UPDATE;
  SELECT id INTO v_locked FROM learning_modules WHERE id = p_module FOR UPDATE;
  IF p_title IS NULL OR CHAR_LENGTH(TRIM(p_title)) NOT BETWEEN 3 AND 120 OR NOT REGEXP_LIKE(p_title, '[^[:space:]]')
    OR p_position IS NULL OR p_position < 1 OR p_content IS NULL OR CHAR_LENGTH(p_content) > 10000
    OR p_status IS NULL OR p_status NOT IN ('draft','published','archived') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  SET p_content = TRIM(p_content);
  SET p_video = NULLIF(TRIM(p_video), '');
  IF p_video IS NOT NULL AND NOT REGEXP_LIKE(p_video, '^https://www[.]youtube[.]com/watch[?]v=[a-zA-Z0-9_-]{11}$|^https://vimeo[.]com/[0-9]{1,20}$', 'c') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  IF p_status = 'published' AND CHAR_LENGTH(p_content) < 20 AND p_video IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEARNING_CONTENT_REQUIRED'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO learning_lessons(module_id, title, position, content, video_url, status, created_by)
      VALUES(p_module, TRIM(p_title), p_position, p_content, p_video, p_status, p_actor);
    SET p_id = LAST_INSERT_ID();
  ELSE
    SELECT module_id INTO v_module FROM learning_lessons WHERE id = p_id FOR UPDATE;
    IF v_module IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
    IF v_module <> p_module THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEARNING_PARENT_MISMATCH'; END IF;
    UPDATE learning_lessons SET title = TRIM(p_title), position = p_position, content = p_content, video_url = p_video, status = p_status WHERE id = p_id;
  END IF;
  INSERT INTO audit_logs(actor_id, action, entity, entity_id, detail) VALUES(p_actor, 'learning.lesson_saved', 'learning_lessons', p_id, JSON_OBJECT('module_id', p_module, 'status', p_status));
  SELECT p_id AS id;
  COMMIT;
END$$

CREATE PROCEDURE sp_learning_progress_save(IN p_actor INT, IN p_lesson INT, IN p_completed BOOLEAN)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_course INT DEFAULT NULL;
  DECLARE v_module INT;
  DECLARE v_locked INT DEFAULT NULL;
  DECLARE v_previous BOOLEAN;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  IF p_completed IS NULL OR p_completed NOT IN (0,1) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION'; END IF;
  SELECT m.course_id, m.id INTO v_course, v_module FROM learning_lessons l INNER JOIN learning_modules m ON m.id = l.module_id WHERE l.id = p_lesson;
  IF v_course IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  START TRANSACTION;
  -- El bloqueo de la inscripción evita guardar avance después de una revocación concurrente.
  CALL sp_learning_authorize(p_actor, v_course, FALSE);
  SELECT id INTO v_locked FROM learning_modules WHERE id = v_module AND status = 'published' FOR SHARE;
  IF v_locked IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  SET v_locked = NULL;
  SELECT id INTO v_locked FROM learning_lessons WHERE id = p_lesson AND status = 'published' FOR SHARE;
  IF v_locked IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'NOT_FOUND'; END IF;
  -- El upsert obtiene el bloqueo exclusivo sin la carrera de un SELECT sobre una fila inexistente.
  INSERT INTO learning_progress(user_id, lesson_id, completed) VALUES(p_actor, p_lesson, FALSE)
    ON DUPLICATE KEY UPDATE user_id = learning_progress.user_id;
  SELECT completed INTO v_previous FROM learning_progress WHERE user_id = p_actor AND lesson_id = p_lesson FOR UPDATE;
  IF v_previous <> p_completed THEN
    UPDATE learning_progress SET completed = p_completed, completed_at = IF(p_completed, UTC_TIMESTAMP(), NULL)
      WHERE user_id = p_actor AND lesson_id = p_lesson;
    INSERT INTO audit_logs(actor_id, action, entity, entity_id, detail) VALUES(p_actor, 'learning.progress_changed', 'learning_lessons', p_lesson, JSON_OBJECT('completed', p_completed));
  END IF;
  SELECT lesson_id, completed, completed_at, updated_at, v_course AS course_id FROM learning_progress WHERE user_id = p_actor AND lesson_id = p_lesson;
  COMMIT;
END$$

DELIMITER ;
