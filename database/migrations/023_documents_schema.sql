CREATE TABLE course_certificates (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  folio CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id INT NOT NULL,
  course_id INT NOT NULL,
  attempt_id INT NOT NULL,
  student_name_snapshot VARCHAR(201) NOT NULL,
  course_title_snapshot VARCHAR(120) NOT NULL,
  issuer_snapshot VARCHAR(150) NOT NULL,
  score_snapshot DECIMAL(5,2) NOT NULL,
  approved_at DATETIME NOT NULL,
  issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  environment ENUM('local','sandbox','production') NOT NULL,
  status ENUM('active','revoked') NOT NULL DEFAULT 'active',
  revoked_at DATETIME NULL,
  revoked_by INT NULL,
  revoked_reason VARCHAR(500) NULL,
  UNIQUE KEY uq_certificate_folio(folio),
  UNIQUE KEY uq_certificate_owner_course(user_id,course_id),
  KEY ix_certificate_list(issued_at,id),
  CONSTRAINT fk_certificate_user FOREIGN KEY(user_id) REFERENCES users(id),
  CONSTRAINT fk_certificate_course FOREIGN KEY(course_id) REFERENCES courses(id),
  CONSTRAINT fk_certificate_attempt FOREIGN KEY(attempt_id) REFERENCES assessment_attempts(id),
  CONSTRAINT fk_certificate_revoker FOREIGN KEY(revoked_by) REFERENCES users(id),
  CONSTRAINT ck_certificate_score CHECK(score_snapshot BETWEEN 80 AND 100),
  CONSTRAINT ck_certificate_state CHECK((status='active' AND revoked_at IS NULL AND revoked_reason IS NULL AND revoked_by IS NULL)
    OR (status='revoked' AND revoked_at IS NOT NULL AND revoked_reason IS NOT NULL))
) ENGINE=InnoDB;

-- La vigencia académica no depende de que el usuario pueda iniciar sesión hoy.
CREATE ALGORITHM=MERGE SQL SECURITY DEFINER VIEW certificate_entitlements AS
SELECT p.id AS payment_id,r.user_id,r.course_id_snapshot AS course_id
FROM payment_orders p LEFT JOIN payment_resolutions x ON x.payment_id=p.id
INNER JOIN reservations r ON r.id=COALESCE(CASE WHEN x.kind='reassign' AND x.status='completed' THEN x.target_reservation_id END,p.reservation_id)
WHERE p.status='paid' AND p.provider_has_refund=FALSE AND r.status='confirmed' AND r.user_id=p.user_id
  AND (x.id IS NULL OR (x.kind='reassign' AND x.status='completed'));

CREATE SQL SECURITY DEFINER VIEW certificate_details AS
SELECT c.*, (c.status='active' AND EXISTS(SELECT 1 FROM certificate_entitlements e WHERE e.user_id=c.user_id AND e.course_id=c.course_id)) AS is_valid
FROM course_certificates c;

CREATE TABLE document_mail_requests (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  request_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id INT NOT NULL,
  kind ENUM('certificate','receipt') NOT NULL,
  document_ref VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  recipient VARCHAR(254) NOT NULL,
  status ENUM('pending','accepted','saved','failed','unknown') NOT NULL DEFAULT 'pending',
  reserved_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at DATETIME NULL,
  UNIQUE KEY uq_document_mail_request(request_key),
  KEY ix_document_mail_limit(user_id,kind,document_ref,reserved_at),
  CONSTRAINT fk_document_mail_user FOREIGN KEY(user_id) REFERENCES users(id)
) ENGINE=InnoDB;
