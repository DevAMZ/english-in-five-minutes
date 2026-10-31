DELIMITER $$

CREATE PROCEDURE sp_google_challenge_start(
  IN p_nonce CHAR(64), IN p_browser CHAR(64), IN p_purpose VARCHAR(10),
  IN p_user INT, IN p_session CHAR(64), IN p_password VARCHAR(100)
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_user INT;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  IF p_nonce IS NULL OR p_browser IS NULL OR p_nonce NOT REGEXP '^[a-f0-9]{64}$'
    OR p_browser NOT REGEXP '^[a-f0-9]{64}$' OR p_purpose IS NULL OR p_purpose NOT IN ('login', 'link') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION';
  END IF;
  START TRANSACTION;
  IF p_purpose = 'link' THEN
    SELECT id INTO v_user FROM users WHERE id = p_user AND active = TRUE
      AND password_hash IS NOT NULL AND BINARY password_hash = BINARY p_password FOR UPDATE;
    IF v_user IS NULL OR NOT EXISTS(SELECT 1 FROM sessions WHERE user_id = v_user
      AND token_hash = p_session AND expires_at > UTC_TIMESTAMP()) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'UNAUTHORIZED';
    END IF;
  ELSEIF p_user IS NOT NULL OR p_session IS NOT NULL OR p_password IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION';
  END IF;
  DELETE FROM google_challenges WHERE expires_at < UTC_TIMESTAMP() LIMIT 100;
  INSERT INTO google_challenges(nonce_hash, browser_hash, purpose, user_id, session_hash, password_snapshot, expires_at)
    VALUES(p_nonce, p_browser, p_purpose, p_user, p_session, p_password, UTC_TIMESTAMP() + INTERVAL 5 MINUTE);
  COMMIT;
END$$

CREATE PROCEDURE sp_google_challenge_get(IN p_nonce CHAR(64), IN p_browser CHAR(64))
SQL SECURITY DEFINER
BEGIN
  SELECT purpose, user_id, session_hash FROM google_challenges
  WHERE nonce_hash = p_nonce AND browser_hash = p_browser
    AND consumed_at IS NULL AND expires_at > UTC_TIMESTAMP() LIMIT 1;
END$$

CREATE PROCEDURE sp_google_account_state(IN p_subject VARCHAR(255), IN p_email VARCHAR(254))
SQL SECURITY DEFINER
BEGIN
  SELECT EXISTS(SELECT 1 FROM google_identities WHERE subject = p_subject) AS linked,
    EXISTS(SELECT 1 FROM users WHERE email = p_email) AS email_exists;
END$$

CREATE PROCEDURE sp_google_signin(
  IN p_nonce CHAR(64), IN p_browser CHAR(64), IN p_subject VARCHAR(255),
  IN p_email VARCHAR(254), IN p_first VARCHAR(100), IN p_last VARCHAR(100), IN p_token CHAR(64)
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_challenge INT;
  DECLARE v_user INT;
  DECLARE v_active BOOLEAN;
  DECLARE v_lock VARCHAR(40);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  IF p_subject IS NULL OR p_subject NOT REGEXP '^[A-Za-z0-9_-]{1,255}$'
    OR p_email IS NULL OR CHAR_LENGTH(p_email) < 3
    OR p_token IS NULL OR p_token NOT REGEXP '^[a-f0-9]{64}$' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION';
  END IF;
  START TRANSACTION;
  SELECT id INTO v_challenge FROM google_challenges WHERE nonce_hash = p_nonce AND browser_hash = p_browser
    AND purpose = 'login' AND consumed_at IS NULL AND expires_at > UTC_TIMESTAMP() FOR UPDATE;
  IF v_challenge IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'GOOGLE_CHALLENGE_INVALID'; END IF;
  -- Bloqueo por identidad; las cuentas de Google distintas no comparten un bloqueo global.
  SET v_lock = CONCAT('google:', LEFT(SHA2(p_subject, 256), 32));
  INSERT INTO app_locks(name) VALUES(v_lock) ON DUPLICATE KEY UPDATE name = v_lock;
  SELECT user_id INTO v_user FROM google_identities WHERE subject = p_subject;
  IF v_user IS NULL THEN
    IF EXISTS(SELECT 1 FROM users WHERE email = p_email) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'GOOGLE_LINK_REQUIRED';
    END IF;
    IF p_first IS NULL OR p_last IS NULL OR CHAR_LENGTH(TRIM(p_first)) < 2 OR CHAR_LENGTH(TRIM(p_last)) < 2 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION';
    END IF;
    INSERT INTO users(first_name, last_name, email, password_hash, role)
      VALUES(TRIM(p_first), TRIM(p_last), p_email, NULL, 'student');
    SET v_user = LAST_INSERT_ID();
    INSERT INTO google_identities(user_id, subject, email) VALUES(v_user, p_subject, p_email);
    INSERT INTO audit_logs(actor_id, action, entity, entity_id) VALUES(v_user, 'google.signup', 'users', v_user);
  END IF;
  SELECT active INTO v_active FROM users WHERE id = v_user FOR UPDATE;
  IF v_active IS NULL OR v_active = FALSE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'UNAUTHORIZED'; END IF;
  UPDATE google_challenges SET consumed_at = UTC_TIMESTAMP() WHERE id = v_challenge;
  INSERT INTO sessions(user_id, token_hash, expires_at) VALUES(v_user, p_token, UTC_TIMESTAMP() + INTERVAL 8 HOUR);
  UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = v_user;
  SELECT id, first_name, last_name, email, phone, role, created_at FROM users WHERE id = v_user;
  COMMIT;
END$$

CREATE PROCEDURE sp_google_link(
  IN p_nonce CHAR(64), IN p_browser CHAR(64), IN p_user INT,
  IN p_session CHAR(64), IN p_subject VARCHAR(255), IN p_email VARCHAR(254)
)
SQL SECURITY DEFINER
BEGIN
  DECLARE v_challenge INT;
  DECLARE v_snapshot VARCHAR(100);
  DECLARE v_email VARCHAR(254);
  DECLARE v_password VARCHAR(100);
  DECLARE v_lock VARCHAR(40);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  IF p_subject IS NULL OR p_subject NOT REGEXP '^[A-Za-z0-9_-]{1,255}$' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION';
  END IF;
  START TRANSACTION;
  SELECT id, password_snapshot INTO v_challenge, v_snapshot FROM google_challenges
    WHERE nonce_hash = p_nonce AND browser_hash = p_browser AND purpose = 'link'
      AND user_id = p_user AND session_hash = p_session AND consumed_at IS NULL
      AND expires_at > UTC_TIMESTAMP() FOR UPDATE;
  IF v_challenge IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'GOOGLE_CHALLENGE_INVALID'; END IF;
  SET v_lock = CONCAT('google:', LEFT(SHA2(p_subject, 256), 32));
  INSERT INTO app_locks(name) VALUES(v_lock) ON DUPLICATE KEY UPDATE name = v_lock;
  SELECT email, password_hash INTO v_email, v_password FROM users WHERE id = p_user AND active = TRUE FOR UPDATE;
  IF v_email IS NULL OR v_password IS NULL OR NOT (BINARY v_password <=> BINARY v_snapshot)
    OR NOT EXISTS(SELECT 1 FROM sessions WHERE user_id = p_user AND token_hash = p_session AND expires_at > UTC_TIMESTAMP()) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'UNAUTHORIZED';
  END IF;
  IF p_email IS NULL OR v_email <> p_email THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'GOOGLE_EMAIL_MISMATCH';
  END IF;
  IF EXISTS(SELECT 1 FROM google_identities WHERE user_id = p_user OR subject = p_subject) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'GOOGLE_ALREADY_LINKED';
  END IF;
  INSERT INTO google_identities(user_id, subject, email) VALUES(p_user, p_subject, p_email);
  UPDATE google_challenges SET consumed_at = UTC_TIMESTAMP() WHERE id = v_challenge;
  INSERT INTO audit_logs(actor_id, action, entity, entity_id) VALUES(p_user, 'google.link', 'users', p_user);
  COMMIT;
END$$

CREATE PROCEDURE sp_google_status(IN p_user INT)
SQL SECURITY DEFINER
BEGIN
  IF NOT EXISTS(SELECT 1 FROM users WHERE id = p_user AND active = TRUE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'UNAUTHORIZED';
  END IF;
  SELECT EXISTS(SELECT 1 FROM google_identities WHERE user_id = p_user) AS linked,
    password_hash IS NOT NULL AS has_password FROM users WHERE id = p_user;
END$$

DELIMITER ;
