DROP PROCEDURE sp_google_challenge_get;

DELIMITER $$

CREATE PROCEDURE sp_google_challenge_get(IN p_nonce CHAR(64), IN p_browser CHAR(64))
SQL SECURITY DEFINER
BEGIN
  SELECT purpose, user_id, session_hash,
    TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(), expires_at) AS expires_in
  FROM google_challenges
  WHERE nonce_hash = p_nonce AND browser_hash = p_browser
    AND consumed_at IS NULL AND expires_at > UTC_TIMESTAMP() LIMIT 1;
END$$

DELIMITER ;
