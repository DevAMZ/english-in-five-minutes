DELIMITER $$

CREATE PROCEDURE sp_assessment_validate(IN p_questions JSON)
SQL SECURITY DEFINER
BEGIN
  DECLARE i INT DEFAULT 0;
  DECLARE j INT;
  DECLARE q JSON;
  DECLARE opt JSON;
  IF p_questions IS NULL OR JSON_TYPE(p_questions) <> 'ARRAY' OR JSON_LENGTH(p_questions) NOT BETWEEN 1 AND 50
    OR OCTET_LENGTH(CAST(p_questions AS CHAR CHARACTER SET utf8mb4)) > 50000 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION';
  END IF;
  WHILE i < JSON_LENGTH(p_questions) DO
    SET q = JSON_EXTRACT(p_questions, CONCAT('$[',i,']'));
    IF JSON_TYPE(q) <> 'OBJECT' OR JSON_LENGTH(q) <> 4
      OR NOT JSON_CONTAINS_PATH(q, 'all', '$.prompt', '$.options', '$.correctIndex', '$.explanation')
      OR JSON_TYPE(JSON_EXTRACT(q,'$.prompt')) <> 'STRING'
      OR CHAR_LENGTH(TRIM(JSON_UNQUOTE(JSON_EXTRACT(q,'$.prompt')))) NOT BETWEEN 3 AND 500
      OR JSON_TYPE(JSON_EXTRACT(q,'$.explanation')) <> 'STRING'
      OR CHAR_LENGTH(TRIM(JSON_UNQUOTE(JSON_EXTRACT(q,'$.explanation')))) NOT BETWEEN 3 AND 1000
      OR JSON_TYPE(JSON_EXTRACT(q,'$.options')) <> 'ARRAY' OR JSON_LENGTH(q,'$.options') NOT BETWEEN 2 AND 6
      OR JSON_TYPE(JSON_EXTRACT(q,'$.correctIndex')) <> 'INTEGER'
      OR CAST(JSON_UNQUOTE(JSON_EXTRACT(q,'$.correctIndex')) AS SIGNED) NOT BETWEEN 0 AND JSON_LENGTH(q,'$.options') - 1 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION';
    END IF;
    SET j = 0;
    WHILE j < JSON_LENGTH(q,'$.options') DO
      SET opt = JSON_EXTRACT(q, CONCAT('$.options[',j,']'));
      IF JSON_TYPE(opt) <> 'STRING' OR CHAR_LENGTH(TRIM(JSON_UNQUOTE(opt))) NOT BETWEEN 1 AND 200 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION';
      END IF;
      SET j = j + 1;
    END WHILE;
    SET i = i + 1;
  END WHILE;
END$$

CREATE PROCEDURE sp_assessment_admin_get(IN p_actor INT, IN p_course INT)
SQL SECURITY DEFINER
BEGIN
  CALL sp_learning_authorize(p_actor,p_course,TRUE);
  SELECT course_id, title, status, revision, questions, updated_at FROM course_assessments WHERE course_id=p_course;
END$$

CREATE PROCEDURE sp_assessment_save(IN p_actor INT, IN p_course INT, IN p_revision INT, IN p_title VARCHAR(120), IN p_status VARCHAR(20), IN p_questions JSON)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_lock INT;
  DECLARE v_revision INT DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  SELECT id INTO v_lock FROM courses WHERE id=p_course FOR UPDATE;
  CALL sp_learning_authorize(p_actor,p_course,TRUE);
  IF p_title IS NULL OR CHAR_LENGTH(TRIM(p_title)) NOT BETWEEN 3 AND 120 OR p_status IS NULL OR p_status NOT IN ('draft','published')
    OR p_revision IS NULL OR p_revision < 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='VALIDATION'; END IF;
  CALL sp_assessment_validate(p_questions);
  SELECT revision INTO v_revision FROM course_assessments WHERE course_id=p_course FOR UPDATE;
  IF p_revision <> v_revision THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='ASSESSMENT_CHANGED'; END IF;
  INSERT INTO course_assessments(course_id,title,status,revision,questions,updated_by)
    VALUES(p_course,TRIM(p_title),p_status,v_revision+1,p_questions,p_actor)
    ON DUPLICATE KEY UPDATE title=TRIM(p_title),status=p_status,revision=v_revision+1,questions=p_questions,updated_by=p_actor;
  INSERT INTO audit_logs(actor_id,action,entity,entity_id,detail) VALUES(p_actor,'assessment.saved','courses',p_course,JSON_OBJECT('revision',v_revision+1,'status',p_status));
  COMMIT;
  SELECT p_course AS course_id,v_revision+1 AS revision;
END$$

CREATE PROCEDURE sp_assessment_summary(IN p_actor INT, IN p_course INT, IN p_page INT, IN p_limit INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_offset INT;
  CALL sp_learning_authorize(p_actor,p_course,FALSE);
  IF p_page IS NULL OR p_limit IS NULL OR p_page NOT BETWEEN 1 AND 100000 OR p_limit NOT BETWEEN 1 AND 100 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='VALIDATION'; END IF;
  SET v_offset=(p_page-1)*p_limit;
  SELECT c.id AS course_id,c.title AS course_title,a.title,a.revision,JSON_LENGTH(a.questions) AS total_questions,
    (SELECT COUNT(*) FROM learning_visible_lessons l WHERE l.course_id=p_course) AS total_lessons,
    (SELECT COUNT(*) FROM learning_visible_lessons l INNER JOIN learning_progress g ON g.lesson_id=l.id
      WHERE l.course_id=p_course AND g.user_id=p_actor AND g.completed=TRUE) AS completed_lessons,
    (SELECT COUNT(*) FROM assessment_attempts t WHERE t.course_id=p_course AND t.user_id=p_actor) AS attempts_used,
    (SELECT t.id FROM assessment_attempts t WHERE t.course_id=p_course AND t.user_id=p_actor AND t.submitted_at IS NULL LIMIT 1) AS active_attempt_id
    FROM courses c LEFT JOIN course_assessments a ON a.course_id=c.id AND a.status='published' WHERE c.id=p_course;
  SELECT id,attempt_number,title_snapshot,assessment_revision,total_questions,correct_count,score_percent,passed,started_at,submitted_at
    FROM assessment_attempts WHERE course_id=p_course AND user_id=p_actor ORDER BY id DESC LIMIT p_limit OFFSET v_offset;
  SELECT COUNT(*) AS total FROM assessment_attempts WHERE course_id=p_course AND user_id=p_actor;
END$$

CREATE PROCEDURE sp_assessment_start(IN p_actor INT, IN p_course INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_lock INT;
  DECLARE v_id INT DEFAULT NULL;
  DECLARE v_count INT;
  DECLARE v_revision INT DEFAULT NULL;
  DECLARE v_title VARCHAR(120);
  DECLARE v_questions JSON;
  DECLARE v_lessons INT;
  DECLARE v_completed INT;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  -- Serializa el contador y la instantánea con la edición del contenido del curso.
  SELECT id INTO v_lock FROM courses WHERE id=p_course FOR UPDATE;
  CALL sp_learning_authorize(p_actor,p_course,FALSE);
  SELECT id INTO v_id FROM assessment_attempts WHERE course_id=p_course AND user_id=p_actor AND submitted_at IS NULL LIMIT 1 FOR UPDATE;
  IF v_id IS NULL THEN
    SELECT COUNT(*) INTO v_count FROM assessment_attempts WHERE course_id=p_course AND user_id=p_actor;
    IF v_count >= 3 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='ASSESSMENT_LIMIT'; END IF;
    SELECT revision,title,questions INTO v_revision,v_title,v_questions FROM course_assessments WHERE course_id=p_course AND status='published' FOR SHARE;
    IF v_revision IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='ASSESSMENT_UNAVAILABLE'; END IF;
    SELECT COUNT(*) INTO v_lessons FROM learning_visible_lessons WHERE course_id=p_course;
    SELECT COUNT(*) INTO v_completed FROM learning_visible_lessons l INNER JOIN learning_progress g ON g.lesson_id=l.id
      WHERE l.course_id=p_course AND g.user_id=p_actor AND g.completed=TRUE;
    IF v_lessons=0 OR v_completed<>v_lessons THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='ASSESSMENT_LOCKED'; END IF;
    INSERT INTO assessment_attempts(course_id,user_id,attempt_number,assessment_revision,title_snapshot,questions_snapshot,total_questions)
      VALUES(p_course,p_actor,v_count+1,v_revision,v_title,v_questions,JSON_LENGTH(v_questions));
    SET v_id=LAST_INSERT_ID();
    INSERT INTO audit_logs(actor_id,action,entity,entity_id,detail) VALUES(p_actor,'assessment.started','assessment_attempts',v_id,JSON_OBJECT('course_id',p_course));
  END IF;
  COMMIT;
  SELECT v_id AS id;
END$$

CREATE PROCEDURE sp_assessment_attempt_get(IN p_actor INT, IN p_attempt INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_course INT DEFAULT NULL;
  SELECT course_id INTO v_course FROM assessment_attempts WHERE id=p_attempt AND user_id=p_actor;
  IF v_course IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='NOT_FOUND'; END IF;
  CALL sp_learning_authorize(p_actor,v_course,FALSE);
  SELECT id,course_id,attempt_number,title_snapshot,assessment_revision,total_questions,correct_count,score_percent,passed,started_at,submitted_at
    FROM assessment_attempts WHERE id=p_attempt;
  -- Nunca devuelve soluciones ni explicaciones de un intento sin entregar.
  SELECT q.question_id,q.prompt,q.options,
    IF(t.submitted_at IS NULL,NULL,JSON_EXTRACT(t.questions_snapshot,CONCAT('$[',q.question_id-1,'].correctIndex'))) AS correct_index,
    IF(t.submitted_at IS NULL,NULL,JSON_UNQUOTE(JSON_EXTRACT(t.questions_snapshot,CONCAT('$[',q.question_id-1,'].explanation')))) AS explanation,
    (SELECT r.option_index FROM JSON_TABLE(COALESCE(t.answers,JSON_ARRAY()),'$[*]' COLUMNS(question_id INT PATH '$.questionId',option_index INT PATH '$.optionIndex')) r WHERE r.question_id=q.question_id) AS selected_index
    FROM assessment_attempts t INNER JOIN JSON_TABLE(t.questions_snapshot,'$[*]' COLUMNS(question_id FOR ORDINALITY,prompt VARCHAR(500) PATH '$.prompt',options JSON PATH '$.options')) q ON TRUE
    WHERE t.id=p_attempt ORDER BY q.question_id;
END$$

CREATE PROCEDURE sp_assessment_submit(IN p_actor INT, IN p_attempt INT, IN p_answers JSON)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_course INT DEFAULT NULL;
  DECLARE v_lock INT;
  DECLARE v_submitted DATETIME;
  DECLARE v_questions JSON;
  DECLARE v_total INT;
  DECLARE v_correct INT DEFAULT 0;
  DECLARE i INT DEFAULT 0;
  DECLARE a JSON;
  DECLARE qid INT;
  DECLARE idx INT;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  SELECT course_id INTO v_course FROM assessment_attempts WHERE id=p_attempt AND user_id=p_actor;
  IF v_course IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='NOT_FOUND'; END IF;
  START TRANSACTION;
  SELECT id INTO v_lock FROM courses WHERE id=v_course FOR UPDATE;
  CALL sp_learning_authorize(p_actor,v_course,FALSE);
  SELECT submitted_at,questions_snapshot,total_questions INTO v_submitted,v_questions,v_total
    FROM assessment_attempts WHERE id=p_attempt AND user_id=p_actor FOR UPDATE;
  IF v_submitted IS NULL THEN
    IF p_answers IS NULL OR JSON_TYPE(p_answers)<>'ARRAY' OR JSON_LENGTH(p_answers)<>v_total THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='ASSESSMENT_ANSWERS'; END IF;
    WHILE i<v_total DO
      SET a=JSON_EXTRACT(p_answers,CONCAT('$[',i,']'));
      IF JSON_TYPE(a)<>'OBJECT' OR JSON_LENGTH(a)<>2 OR NOT JSON_CONTAINS_PATH(a,'all','$.questionId','$.optionIndex')
        OR JSON_TYPE(JSON_EXTRACT(a,'$.questionId'))<>'INTEGER' OR JSON_TYPE(JSON_EXTRACT(a,'$.optionIndex'))<>'INTEGER' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='ASSESSMENT_ANSWERS'; END IF;
      SET qid=CAST(JSON_UNQUOTE(JSON_EXTRACT(a,'$.questionId')) AS SIGNED);
      SET idx=CAST(JSON_UNQUOTE(JSON_EXTRACT(a,'$.optionIndex')) AS SIGNED);
      IF qid NOT BETWEEN 1 AND v_total OR idx NOT BETWEEN 0 AND JSON_LENGTH(v_questions,CONCAT('$[',qid-1,'].options'))-1
        OR (SELECT COUNT(*) FROM JSON_TABLE(p_answers,'$[*]' COLUMNS(question_id INT PATH '$.questionId')) r WHERE r.question_id=qid)<>1 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='ASSESSMENT_ANSWERS'; END IF;
      IF idx=CAST(JSON_UNQUOTE(JSON_EXTRACT(v_questions,CONCAT('$[',qid-1,'].correctIndex'))) AS SIGNED) THEN SET v_correct=v_correct+1; END IF;
      SET i=i+1;
    END WHILE;
    UPDATE assessment_attempts SET answers=p_answers,correct_count=v_correct,score_percent=ROUND(v_correct*100.0/v_total,2),
      passed=(v_correct*100>=v_total*80),submitted_at=UTC_TIMESTAMP() WHERE id=p_attempt;
    INSERT INTO audit_logs(actor_id,action,entity,entity_id,detail) VALUES(p_actor,'assessment.submitted','assessment_attempts',p_attempt,JSON_OBJECT('correct_count',v_correct,'total_questions',v_total));
  END IF;
  COMMIT;
  SELECT p_attempt AS id;
END$$

DELIMITER ;
