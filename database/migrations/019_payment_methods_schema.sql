ALTER TABLE payment_orders
  ADD COLUMN payment_method ENUM('card','store','bank_account','alipay') NOT NULL DEFAULT 'card',
  ADD COLUMN installments INT NOT NULL DEFAULT 1,
  ADD COLUMN points_mode ENUM('NONE','MIXED','ONLY_POINTS') NOT NULL DEFAULT 'NONE',
  ADD COLUMN points_used INT NULL,
  ADD COLUMN points_paid_amount DECIMAL(10,2) NULL,
  ADD COLUMN points_caption VARCHAR(1000) NULL,
  ADD COLUMN reference_expires_at DATETIME NULL,
  ADD COLUMN payment_reference VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN barcode_url VARCHAR(1000) NULL,
  ADD COLUMN payment_clabe VARCHAR(18) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN payment_bank VARCHAR(100) NULL,
  ADD CONSTRAINT ck_payment_plan CHECK(installments IN (1,3,6,9,12,18) AND (installments = 1 OR points_mode = 'NONE') AND
    (payment_method = 'card' OR (installments = 1 AND points_mode = 'NONE')));
ALTER TABLE payment_resolutions
  DROP CHECK ck_resolution_kind,
  MODIFY COLUMN kind ENUM('reassign','refund','external_refund') NOT NULL,
  ADD COLUMN evidence_reference VARCHAR(120) NULL,
  ADD CONSTRAINT ck_resolution_kind CHECK((kind IN ('refund','external_refund') AND target_reservation_id IS NULL) OR
    (kind = 'reassign' AND status = 'completed' AND target_reservation_id IS NOT NULL));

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
  x.created_at AS resolution_created_at, x.completed_at AS resolution_completed_at,
  p.payment_method, p.installments, p.points_mode, p.points_used, p.points_paid_amount, p.points_caption, p.reference_expires_at, p.payment_reference,
  p.barcode_url, p.payment_clabe, p.payment_bank, x.evidence_reference, UTC_TIMESTAMP() AS server_now
FROM payment_orders p INNER JOIN reservations r ON r.id = p.reservation_id
INNER JOIN users u ON u.id = p.user_id
LEFT JOIN payment_resolutions x ON x.payment_id = p.id
LEFT JOIN reservations t ON t.id = x.target_reservation_id
LEFT JOIN users a ON a.id = x.actor_id;
