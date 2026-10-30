CREATE TABLE course_schedules (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  course_id INT NOT NULL,
  starts_at DATETIME NOT NULL,
  ends_at DATETIME NOT NULL,
  capacity INT NOT NULL,
  status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  created_by INT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_schedule_exact (course_id, starts_at, ends_at),
  KEY ix_schedule_public (status, starts_at, id),
  KEY ix_schedule_course (course_id, starts_at, id),
  CONSTRAINT ck_schedule_capacity CHECK (capacity > 0),
  CONSTRAINT ck_schedule_dates CHECK (ends_at > starts_at),
  CONSTRAINT fk_schedule_course FOREIGN KEY (course_id) REFERENCES courses(id),
  CONSTRAINT fk_schedule_creator FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE reservations (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  schedule_id INT NOT NULL,
  user_id INT NOT NULL,
  status ENUM('held', 'confirmed', 'cancelled', 'expired') NOT NULL DEFAULT 'held',
  expires_at DATETIME NOT NULL,
  price_snapshot DECIMAL(10,2) NOT NULL,
  course_title_snapshot VARCHAR(120) NOT NULL,
  active_user_id INT GENERATED ALWAYS AS (
    CASE WHEN status IN ('held', 'confirmed') THEN user_id ELSE NULL END
  ) STORED,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reservation_active (schedule_id, active_user_id),
  KEY ix_reservation_seats (schedule_id, status, expires_at),
  KEY ix_reservation_user (user_id, created_at, id),
  KEY ix_reservation_expiry (status, expires_at),
  CONSTRAINT ck_reservation_price CHECK (price_snapshot > 0),
  CONSTRAINT fk_reservation_schedule FOREIGN KEY (schedule_id) REFERENCES course_schedules(id),
  CONSTRAINT fk_reservation_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;
