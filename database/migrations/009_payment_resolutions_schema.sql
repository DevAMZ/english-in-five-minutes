ALTER TABLE payment_orders
  MODIFY COLUMN status ENUM('processing','pending','paid','failed','review','refunded') NOT NULL DEFAULT 'processing',
  ADD COLUMN provider_amount DECIMAL(10,2) NULL,
  ADD COLUMN provider_currency CHAR(3) NULL,
  ADD COLUMN provider_has_refund BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN verified_at DATETIME NULL;

CREATE TABLE payment_resolutions (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  payment_id INT NOT NULL,
  kind ENUM('reassign','refund') NOT NULL,
  status ENUM('processing','completed') NOT NULL,
  actor_id INT NOT NULL,
  reason VARCHAR(250) NOT NULL,
  target_reservation_id INT NULL,
  amount DECIMAL(10,2) NOT NULL,
  currency CHAR(3) NOT NULL,
  provider_refund_id VARCHAR(45) CHARACTER SET ascii COLLATE ascii_bin NULL,
  note VARCHAR(60) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME NULL,
  UNIQUE KEY uq_resolution_payment(payment_id),
  UNIQUE KEY uq_resolution_refund(provider_refund_id),
  UNIQUE KEY uq_resolution_target(target_reservation_id),
  KEY ix_resolution_status(status, id),
  CONSTRAINT fk_resolution_payment FOREIGN KEY(payment_id) REFERENCES payment_orders(id),
  CONSTRAINT fk_resolution_actor FOREIGN KEY(actor_id) REFERENCES users(id),
  CONSTRAINT fk_resolution_target FOREIGN KEY(target_reservation_id) REFERENCES reservations(id),
  CONSTRAINT ck_resolution_reason CHECK(REGEXP_LIKE(reason, '[^[:space:]]')),
  CONSTRAINT ck_resolution_amount CHECK(amount > 0),
  CONSTRAINT ck_resolution_kind CHECK((kind = 'refund' AND target_reservation_id IS NULL) OR
    (kind = 'reassign' AND status = 'completed' AND target_reservation_id IS NOT NULL))
) ENGINE=InnoDB;

CREATE OR REPLACE VIEW payment_details AS
SELECT p.id, p.order_id, p.reservation_id, p.user_id, p.amount, p.currency, p.status,
  p.provider_id, p.provider_status, p.action_url, p.card_last4, p.card_brand, p.reason,
  p.provider_amount, p.provider_currency, p.provider_has_refund, p.verified_at,
  p.paid_at, p.checked_at, p.created_at, r.course_title_snapshot,
  COALESCE(t.starts_at_snapshot, r.starts_at_snapshot) AS starts_at,
  COALESCE(t.ends_at_snapshot, r.ends_at_snapshot) AS ends_at,
  COALESCE(t.schedule_id, r.schedule_id) AS schedule_id,
  r.starts_at_snapshot AS original_starts_at, r.ends_at_snapshot AS original_ends_at,
  r.schedule_id AS original_schedule_id,
  CONCAT(u.first_name, ' ', u.last_name) AS student_name, u.email,
  x.id AS resolution_id, x.kind AS resolution_kind, x.status AS resolution_status,
  x.actor_id AS resolution_actor_id, CONCAT(a.first_name, ' ', a.last_name) AS resolution_actor,
  x.reason AS resolution_reason, x.target_reservation_id,
  x.amount AS resolution_amount, x.currency AS resolution_currency,
  x.provider_refund_id, x.note AS resolution_note,
  x.created_at AS resolution_created_at, x.completed_at AS resolution_completed_at
FROM payment_orders p INNER JOIN reservations r ON r.id = p.reservation_id
INNER JOIN users u ON u.id = p.user_id
LEFT JOIN payment_resolutions x ON x.payment_id = p.id
LEFT JOIN reservations t ON t.id = x.target_reservation_id
LEFT JOIN users a ON a.id = x.actor_id;
