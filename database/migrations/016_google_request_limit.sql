DELIMITER $$

CREATE PROCEDURE sp_google_request_limit(IN p_scope CHAR(64))
SQL SECURITY DEFINER
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;
  IF p_scope IS NULL OR p_scope NOT REGEXP '^[a-f0-9]{64}$' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'VALIDATION';
  END IF;
  START TRANSACTION;
  INSERT INTO request_limits(scope_hash, hits, window_start)
    VALUES(p_scope, 1, UTC_TIMESTAMP())
  ON DUPLICATE KEY UPDATE
    hits = IF(window_start <= UTC_TIMESTAMP() - INTERVAL 60 SECOND, 1, LEAST(hits, 60) + 1),
    window_start = IF(window_start <= UTC_TIMESTAMP() - INTERVAL 60 SECOND, UTC_TIMESTAMP(), window_start);
  SELECT hits <= 60 AS allowed,
    IF(hits <= 60, 0, GREATEST(1, 60 - TIMESTAMPDIFF(SECOND, window_start, UTC_TIMESTAMP()))) AS retry_after
  FROM request_limits WHERE scope_hash = p_scope;
  COMMIT;
END$$

DELIMITER ;
