DELIMITER $$

CREATE PROCEDURE sp_document_actor(IN p_actor INT, IN p_owner INT, IN p_owner_only BOOLEAN)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_role VARCHAR(20) DEFAULT NULL;
  SELECT role INTO v_role FROM users WHERE id=p_actor AND active=TRUE FOR SHARE;
  IF v_role IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='UNAUTHORIZED'; END IF;
  IF p_actor<>p_owner AND (p_owner_only OR v_role NOT IN ('admin','superadmin')) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='FORBIDDEN'; END IF;
END$$

CREATE PROCEDURE sp_certificate_course(IN p_actor INT, IN p_course INT)
SQL SECURITY DEFINER
BEGIN
  CALL sp_learning_authorize(p_actor,p_course,FALSE);
  SELECT * FROM certificate_details WHERE user_id=p_actor AND course_id=p_course;
  SELECT
    (SELECT COUNT(*) FROM learning_visible_lessons WHERE course_id=p_course) AS total_lessons,
    (SELECT COUNT(*) FROM learning_visible_lessons l INNER JOIN learning_progress g ON g.lesson_id=l.id
      WHERE l.course_id=p_course AND g.user_id=p_actor AND g.completed=TRUE) AS completed_lessons,
    EXISTS(SELECT 1 FROM assessment_attempts WHERE user_id=p_actor AND course_id=p_course AND passed=TRUE AND submitted_at IS NOT NULL) AS has_passed;
END$$

CREATE PROCEDURE sp_certificate_issue(IN p_actor INT, IN p_course INT, IN p_folio CHAR(64), IN p_issuer VARCHAR(150), IN p_environment VARCHAR(20))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_lock INT;
  DECLARE v_id INT DEFAULT NULL;
  DECLARE v_status VARCHAR(20);
  DECLARE v_attempt INT DEFAULT NULL;
  DECLARE v_score DECIMAL(5,2);
  DECLARE v_approved DATETIME;
  DECLARE v_total INT;
  DECLARE v_done INT;
  DECLARE v_first VARCHAR(100);
  DECLARE v_last VARCHAR(100);
  DECLARE v_title VARCHAR(120);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  SELECT id,title INTO v_lock,v_title FROM courses WHERE id=p_course FOR UPDATE;
  CALL sp_learning_authorize(p_actor,p_course,FALSE);
  SELECT id,status INTO v_id,v_status FROM course_certificates WHERE user_id=p_actor AND course_id=p_course FOR UPDATE;
  IF v_id IS NULL THEN
    IF p_folio IS NULL OR NOT REGEXP_LIKE(p_folio,'^[a-f0-9]{64}$','c') OR p_issuer IS NULL OR CHAR_LENGTH(TRIM(p_issuer)) NOT BETWEEN 3 AND 150
      OR p_environment IS NULL OR p_environment NOT IN ('local','sandbox','production') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='VALIDATION'; END IF;
    SELECT first_name,last_name INTO v_first,v_last FROM users WHERE id=p_actor FOR SHARE;
    IF CHAR_LENGTH(TRIM(v_first))<2 OR CHAR_LENGTH(TRIM(v_last))<2 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='CERTIFICATE_NAME'; END IF;
    SELECT COUNT(*) INTO v_total FROM learning_visible_lessons WHERE course_id=p_course;
    SELECT COUNT(*) INTO v_done FROM learning_visible_lessons l INNER JOIN learning_progress g ON g.lesson_id=l.id
      WHERE l.course_id=p_course AND g.user_id=p_actor AND g.completed=TRUE;
    SELECT id,score_percent,submitted_at INTO v_attempt,v_score,v_approved FROM assessment_attempts
      WHERE user_id=p_actor AND course_id=p_course AND passed=TRUE AND submitted_at IS NOT NULL AND correct_count*100>=total_questions*80
      ORDER BY submitted_at,id LIMIT 1 FOR SHARE;
    IF v_total=0 OR v_total<>v_done OR v_attempt IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='CERTIFICATE_REQUIREMENTS'; END IF;
    INSERT INTO course_certificates(folio,user_id,course_id,attempt_id,student_name_snapshot,course_title_snapshot,issuer_snapshot,score_snapshot,approved_at,environment)
      VALUES(p_folio,p_actor,p_course,v_attempt,CONCAT(TRIM(v_first),' ',TRIM(v_last)),v_title,TRIM(p_issuer),v_score,v_approved,p_environment);
    SET v_id=LAST_INSERT_ID();
    INSERT INTO audit_logs(actor_id,action,entity,entity_id,detail) VALUES(p_actor,'certificate.issued','course_certificates',v_id,JSON_OBJECT('course_id',p_course,'attempt_id',v_attempt));
  ELSEIF v_status='revoked' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='CERTIFICATE_REVOKED';
  END IF;
  COMMIT;
  SELECT * FROM certificate_details WHERE id=v_id;
END$$

CREATE PROCEDURE sp_certificate_get(IN p_actor INT, IN p_folio CHAR(64))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_owner INT DEFAULT NULL;
  SELECT user_id INTO v_owner FROM course_certificates WHERE BINARY folio=BINARY p_folio;
  IF v_owner IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='NOT_FOUND'; END IF;
  CALL sp_document_actor(p_actor,v_owner,FALSE);
  SELECT * FROM certificate_details WHERE BINARY folio=BINARY p_folio;
END$$

CREATE PROCEDURE sp_certificate_verify(IN p_folio CHAR(64))
SQL SECURITY DEFINER
BEGIN
  SELECT folio,CONCAT(LEFT(student_name_snapshot,1),'. ',LEFT(SUBSTRING_INDEX(student_name_snapshot,' ',-1),1),'.') AS student_initials,
    course_title_snapshot AS course_title,issued_at,is_valid FROM certificate_details WHERE BINARY folio=BINARY p_folio;
END$$

CREATE PROCEDURE sp_certificates_admin(IN p_actor INT, IN p_search VARCHAR(100), IN p_status VARCHAR(20), IN p_page INT, IN p_limit INT)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_offset INT;
  CALL sp_document_actor(p_actor,-1,FALSE);
  IF p_search IS NULL OR CHAR_LENGTH(p_search)>100 OR p_status IS NULL OR p_status NOT IN ('','active','revoked') OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 100000
    OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='VALIDATION'; END IF;
  SET v_offset=(p_page-1)*p_limit;
  SELECT id,folio,student_name_snapshot,course_title_snapshot,score_snapshot,issued_at,status,is_valid FROM certificate_details
    WHERE (p_search='' OR LOCATE(p_search,student_name_snapshot)>0 OR LOCATE(p_search,course_title_snapshot)>0 OR LOCATE(p_search,folio)>0)
      AND (p_status='' OR (p_status='active' AND is_valid=TRUE) OR (p_status='revoked' AND is_valid=FALSE))
    ORDER BY id DESC LIMIT p_limit OFFSET v_offset;
  SELECT COUNT(*) AS total FROM certificate_details
    WHERE (p_search='' OR LOCATE(p_search,student_name_snapshot)>0 OR LOCATE(p_search,course_title_snapshot)>0 OR LOCATE(p_search,folio)>0)
      AND (p_status='' OR (p_status='active' AND is_valid=TRUE) OR (p_status='revoked' AND is_valid=FALSE));
END$$

CREATE PROCEDURE sp_certificate_revoke(IN p_actor INT, IN p_folio CHAR(64), IN p_reason VARCHAR(500))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_id INT DEFAULT NULL;
  DECLARE v_state VARCHAR(20);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  START TRANSACTION;
  CALL sp_document_actor(p_actor,-1,FALSE);
  IF p_reason IS NULL OR CHAR_LENGTH(TRIM(p_reason)) NOT BETWEEN 3 AND 500 OR NOT REGEXP_LIKE(p_reason,'[^[:space:]]') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='VALIDATION'; END IF;
  SELECT id,status INTO v_id,v_state FROM course_certificates WHERE BINARY folio=BINARY p_folio FOR UPDATE;
  IF v_id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='NOT_FOUND'; END IF;
  IF v_state='active' THEN
    UPDATE course_certificates SET status='revoked',revoked_at=UTC_TIMESTAMP(),revoked_by=p_actor,revoked_reason=TRIM(p_reason) WHERE id=v_id;
    INSERT INTO audit_logs(actor_id,action,entity,entity_id,detail) VALUES(p_actor,'certificate.revoked','course_certificates',v_id,JSON_OBJECT('reason',TRIM(p_reason)));
  END IF;
  COMMIT;
END$$

CREATE PROCEDURE sp_certificate_access_revoke(IN p_owner INT, IN p_course INT)
SQL SECURITY DEFINER
BEGIN
  UPDATE course_certificates c SET status='revoked',revoked_at=UTC_TIMESTAMP(),revoked_reason='La devolución eliminó la última inscripción válida.'
    WHERE c.user_id=p_owner AND c.course_id=p_course AND c.status='active'
      AND NOT EXISTS(SELECT 1 FROM certificate_entitlements e WHERE e.user_id=c.user_id AND e.course_id=c.course_id);
END$$

-- Se ejecuta después de la confirmación de devolución, no durante una reasignación.
CREATE TRIGGER certificate_payment_refund AFTER UPDATE ON payment_orders FOR EACH ROW
BEGIN
  DECLARE v_course INT;
  IF (OLD.status<>'refunded' AND NEW.status='refunded') OR (OLD.provider_has_refund=FALSE AND NEW.provider_has_refund=TRUE) THEN
    SELECT course_id_snapshot INTO v_course FROM reservations WHERE id=NEW.reservation_id;
    CALL sp_certificate_access_revoke(NEW.user_id,v_course);
  END IF;
END$$

CREATE PROCEDURE sp_receipt_get(IN p_actor INT, IN p_order VARCHAR(50))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_owner INT DEFAULT NULL;
  DECLARE v_state VARCHAR(20);
  DECLARE v_refund BOOLEAN;
  SELECT user_id,status,provider_has_refund INTO v_owner,v_state,v_refund FROM payment_orders WHERE BINARY order_id=BINARY p_order;
  IF v_owner IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='NOT_FOUND'; END IF;
  CALL sp_document_actor(p_actor,v_owner,FALSE);
  IF v_state<>'paid' OR v_refund THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='RECEIPT_UNAVAILABLE'; END IF;
  SELECT order_id,reservation_id,user_id,student_name,course_title_snapshot,starts_at,ends_at,amount,currency,payment_method,provider_id,
    paid_at,card_brand,card_last4,installments,points_mode,points_used,points_paid_amount,points_caption,payment_reference
    FROM payment_details WHERE BINARY order_id=BINARY p_order;
END$$

CREATE PROCEDURE sp_document_mail_begin(IN p_actor INT, IN p_kind VARCHAR(20), IN p_ref VARCHAR(64), IN p_request CHAR(36))
SQL SECURITY DEFINER
BEGIN
  DECLARE v_email VARCHAR(254) DEFAULT NULL;
  DECLARE v_role VARCHAR(20);
  DECLARE v_owner INT DEFAULT NULL;
  DECLARE v_valid BOOLEAN;
  DECLARE v_id INT DEFAULT NULL;
  DECLARE v_existing_owner INT;
  DECLARE v_existing_kind VARCHAR(20);
  DECLARE v_existing_ref VARCHAR(64);
  DECLARE v_count INT;
  DECLARE v_last DATETIME;
  DECLARE v_created BOOLEAN DEFAULT FALSE;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  IF p_kind IS NULL OR p_kind NOT IN ('certificate','receipt') OR p_ref IS NULL OR p_request IS NULL
    OR NOT REGEXP_LIKE(p_request,'^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$','c') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='VALIDATION'; END IF;
  START TRANSACTION;
  -- Serializa las solicitudes del dueño antes de consultar contadores o enviar.
  SELECT email,role INTO v_email,v_role FROM users WHERE id=p_actor AND active=TRUE FOR UPDATE;
  IF v_email IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='UNAUTHORIZED'; END IF;
  IF p_kind='certificate' THEN
    SELECT user_id,is_valid INTO v_owner,v_valid FROM certificate_details WHERE BINARY folio=BINARY p_ref;
  ELSE
    SELECT user_id,(status='paid' AND provider_has_refund=FALSE) INTO v_owner,v_valid FROM payment_orders WHERE BINARY order_id=BINARY p_ref;
  END IF;
  IF v_owner IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='NOT_FOUND'; END IF;
  IF v_owner<>p_actor THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='FORBIDDEN'; END IF;
  IF NOT v_valid THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='DOCUMENT_UNAVAILABLE'; END IF;
  SELECT id,user_id,kind,document_ref INTO v_id,v_existing_owner,v_existing_kind,v_existing_ref FROM document_mail_requests WHERE BINARY request_key=BINARY p_request;
  IF v_id IS NOT NULL THEN
    IF v_existing_owner<>p_actor OR v_existing_kind<>p_kind OR BINARY v_existing_ref<>BINARY p_ref THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='DOCUMENT_REQUEST_CONFLICT'; END IF;
    UPDATE document_mail_requests SET status='unknown',finished_at=UTC_TIMESTAMP() WHERE id=v_id AND status='pending' AND reserved_at<UTC_TIMESTAMP()-INTERVAL 2 MINUTE;
  ELSE
    SELECT COUNT(*),MAX(reserved_at) INTO v_count,v_last FROM document_mail_requests
      WHERE user_id=p_actor AND kind=p_kind AND BINARY document_ref=BINARY p_ref AND reserved_at>=UTC_DATE();
    IF v_count>=3 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='DOCUMENT_MAIL_LIMIT'; END IF;
    SELECT MAX(reserved_at) INTO v_last FROM document_mail_requests WHERE user_id=p_actor AND kind=p_kind AND BINARY document_ref=BINARY p_ref;
    IF v_last IS NOT NULL AND v_last>UTC_TIMESTAMP()-INTERVAL 5 MINUTE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='DOCUMENT_MAIL_COOLDOWN'; END IF;
    INSERT INTO document_mail_requests(request_key,user_id,kind,document_ref,recipient) VALUES(p_request,p_actor,p_kind,p_ref,v_email);
    SET v_id=LAST_INSERT_ID(); SET v_created=TRUE;
    INSERT INTO audit_logs(actor_id,action,entity,entity_id,detail) VALUES(p_actor,'document.email_requested','document_mail_requests',v_id,JSON_OBJECT('kind',p_kind));
  END IF;
  COMMIT;
  SELECT id,status,recipient,v_created AS created FROM document_mail_requests WHERE id=v_id;
END$$

CREATE PROCEDURE sp_document_mail_finish(IN p_actor INT, IN p_id INT, IN p_status VARCHAR(20))
SQL SECURITY DEFINER
BEGIN
  IF p_status IS NULL OR p_status NOT IN ('accepted','saved','failed','unknown') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='VALIDATION'; END IF;
  UPDATE document_mail_requests SET status=p_status,finished_at=UTC_TIMESTAMP() WHERE id=p_id AND user_id=p_actor
    AND (status='pending' OR (status='unknown' AND p_status IN ('accepted','saved')));
  SELECT id,status FROM document_mail_requests WHERE id=p_id AND user_id=p_actor;
END$$

DELIMITER ;
