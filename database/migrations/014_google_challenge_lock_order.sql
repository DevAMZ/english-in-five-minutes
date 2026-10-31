-- La limpieza acotada se completa antes de bloquear un usuario. Evita invertir el
-- orden desafío -> usuario usado por el acceso y la vinculación de Google.
DROP PROCEDURE sp_google_challenge_start;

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
  DELETE FROM google_challenges WHERE expires_at < UTC_TIMESTAMP() LIMIT 100;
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
  INSERT INTO google_challenges(nonce_hash, browser_hash, purpose, user_id, session_hash, password_snapshot, expires_at)
    VALUES(p_nonce, p_browser, p_purpose, p_user, p_session, p_password, UTC_TIMESTAMP() + INTERVAL 5 MINUTE);
  COMMIT;
END$$

DELIMITER ;
