-- Conservar el curso original para detectar reprogramaciones tras vencer un apartado.
ALTER TABLE reservations ADD COLUMN course_id_snapshot INT NULL;
UPDATE reservations r INNER JOIN course_schedules s ON s.id = r.schedule_id SET r.course_id_snapshot = s.course_id;
ALTER TABLE reservations MODIFY COLUMN course_id_snapshot INT NOT NULL;

-- Los intentos fallidos conservan su historial. Un intento incierto nunca habilita otro cobro.
CREATE TABLE payment_orders (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id VARCHAR(50) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reservation_id INT NOT NULL,
  user_id INT NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'MXN',
  status ENUM('processing','pending','paid','failed','review') NOT NULL DEFAULT 'processing',
  active_reservation_id INT GENERATED ALWAYS AS (CASE WHEN status IN ('processing','pending','paid') THEN reservation_id ELSE NULL END) STORED,
  provider_id VARCHAR(45) CHARACTER SET ascii COLLATE ascii_bin NULL,
  provider_status VARCHAR(40) NULL,
  action_url VARCHAR(1000) NULL,
  card_last4 CHAR(4) NULL,
  card_brand VARCHAR(30) NULL,
  reason VARCHAR(60) NULL,
  paid_at DATETIME NULL,
  checked_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_payment_order(order_id),
  UNIQUE KEY uq_payment_active(active_reservation_id),
  UNIQUE KEY uq_payment_provider(provider_id),
  KEY ix_payment_user(user_id, id),
  KEY ix_payment_status(status, id),
  CONSTRAINT fk_payment_reservation FOREIGN KEY(reservation_id) REFERENCES reservations(id),
  CONSTRAINT fk_payment_user FOREIGN KEY(user_id) REFERENCES users(id),
  CONSTRAINT ck_payment_amount CHECK(amount > 0),
  CONSTRAINT ck_payment_currency CHECK(currency = 'MXN'),
  CONSTRAINT ck_payment_last4 CHECK(card_last4 IS NULL OR card_last4 REGEXP '^[0-9]{4}$')
) ENGINE=InnoDB;

-- Vista interna: únicamente los procedimientos la consultan; la cuenta del API no tiene SELECT.
CREATE VIEW payment_details AS
SELECT p.id, p.order_id, p.reservation_id, p.user_id, p.amount, p.currency, p.status,
  p.provider_id, p.provider_status, p.action_url, p.card_last4, p.card_brand, p.reason,
  p.paid_at, p.checked_at, p.created_at, r.course_title_snapshot,
  r.starts_at_snapshot AS starts_at, r.ends_at_snapshot AS ends_at, r.schedule_id,
  CONCAT(u.first_name, ' ', u.last_name) AS student_name, u.email
FROM payment_orders p INNER JOIN reservations r ON r.id = p.reservation_id
INNER JOIN users u ON u.id = p.user_id;

CREATE TABLE openpay_webhook_verification (
  id INT PRIMARY KEY,
  code VARCHAR(100) NOT NULL,
  received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ck_webhook_singleton CHECK(id = 1)
) ENGINE=InnoDB;
