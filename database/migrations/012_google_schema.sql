ALTER TABLE users MODIFY password_hash VARCHAR(100) NULL;

CREATE TABLE google_identities (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  subject VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  email VARCHAR(254) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_google_subject(subject),
  UNIQUE KEY uq_google_user(user_id),
  CONSTRAINT fk_google_user FOREIGN KEY(user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE google_challenges (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  nonce_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  browser_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  purpose ENUM('login', 'link') NOT NULL,
  user_id INT NULL,
  session_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  password_snapshot VARCHAR(100) NULL,
  expires_at DATETIME NOT NULL,
  consumed_at DATETIME NULL,
  UNIQUE KEY uq_google_nonce(nonce_hash),
  KEY ix_google_challenge_expiry(expires_at),
  CONSTRAINT fk_google_challenge_user FOREIGN KEY(user_id) REFERENCES users(id)
) ENGINE=InnoDB;
