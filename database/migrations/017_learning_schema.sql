CREATE TABLE learning_modules (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  course_id INT NOT NULL,
  title VARCHAR(120) NOT NULL,
  position INT NOT NULL,
  status ENUM('draft','published','archived') NOT NULL DEFAULT 'draft',
  created_by INT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_module_position(course_id, position),
  KEY ix_module_visible(course_id, status, position, id),
  CONSTRAINT fk_module_course FOREIGN KEY(course_id) REFERENCES courses(id),
  CONSTRAINT fk_module_creator FOREIGN KEY(created_by) REFERENCES users(id),
  CONSTRAINT ck_module_title CHECK(CHAR_LENGTH(TRIM(title)) BETWEEN 3 AND 120 AND REGEXP_LIKE(title, '[^[:space:]]')),
  CONSTRAINT ck_module_position CHECK(position > 0)
) ENGINE=InnoDB;

CREATE TABLE learning_lessons (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  module_id INT NOT NULL,
  title VARCHAR(120) NOT NULL,
  position INT NOT NULL,
  content TEXT NOT NULL,
  video_url VARCHAR(1000) CHARACTER SET ascii COLLATE ascii_bin NULL,
  status ENUM('draft','published','archived') NOT NULL DEFAULT 'draft',
  created_by INT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_lesson_position(module_id, position),
  KEY ix_lesson_visible(module_id, status, position, id),
  CONSTRAINT fk_lesson_module FOREIGN KEY(module_id) REFERENCES learning_modules(id),
  CONSTRAINT fk_lesson_creator FOREIGN KEY(created_by) REFERENCES users(id),
  CONSTRAINT ck_lesson_title CHECK(CHAR_LENGTH(TRIM(title)) BETWEEN 3 AND 120 AND REGEXP_LIKE(title, '[^[:space:]]')),
  CONSTRAINT ck_lesson_position CHECK(position > 0),
  CONSTRAINT ck_lesson_content CHECK(CHAR_LENGTH(content) <= 10000),
  CONSTRAINT ck_lesson_video CHECK(video_url IS NULL OR REGEXP_LIKE(video_url,
    '^https://www[.]youtube[.]com/watch[?]v=[a-zA-Z0-9_-]{11}$|^https://vimeo[.]com/[0-9]{1,20}$', 'c')),
  CONSTRAINT ck_lesson_published CHECK(status <> 'published' OR CHAR_LENGTH(TRIM(content)) >= 20 OR video_url IS NOT NULL)
) ENGINE=InnoDB;

CREATE TABLE learning_progress (
  user_id INT NOT NULL,
  lesson_id INT NOT NULL,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at DATETIME NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id, lesson_id),
  KEY ix_progress_lesson(lesson_id, user_id),
  CONSTRAINT fk_progress_user FOREIGN KEY(user_id) REFERENCES users(id),
  CONSTRAINT fk_progress_lesson FOREIGN KEY(lesson_id) REFERENCES learning_lessons(id),
  CONSTRAINT ck_progress_completed CHECK(completed IN (0,1)),
  CONSTRAINT ck_progress_date CHECK((completed = FALSE AND completed_at IS NULL) OR (completed = TRUE AND completed_at IS NOT NULL))
) ENGINE=InnoDB;

-- Sin DISTINCT: permite lecturas con bloqueo y evita materializar todas las inscripciones.
-- EXISTS en los procedimientos elimina duplicados por múltiples compras del mismo curso.
CREATE ALGORITHM=MERGE SQL SECURITY DEFINER VIEW learning_entitlements AS
SELECT p.id AS payment_id, r.user_id, r.course_id_snapshot AS course_id
FROM payment_orders p
LEFT JOIN payment_resolutions x ON x.payment_id = p.id
INNER JOIN reservations r ON r.id = COALESCE(
  CASE WHEN x.kind = 'reassign' AND x.status = 'completed' THEN x.target_reservation_id END,
  p.reservation_id)
INNER JOIN users u ON u.id = r.user_id AND u.active = TRUE
WHERE p.status = 'paid' AND p.provider_has_refund = FALSE
  AND r.status = 'confirmed' AND r.user_id = p.user_id
  AND (x.id IS NULL OR (x.kind = 'reassign' AND x.status = 'completed'));

CREATE ALGORITHM=MERGE SQL SECURITY DEFINER VIEW learning_visible_lessons AS
SELECT l.id, l.module_id, m.course_id, l.title, l.position, l.content, l.video_url,
  m.title AS module_title, m.position AS module_position
FROM learning_lessons l INNER JOIN learning_modules m ON m.id = l.module_id
WHERE l.status = 'published' AND m.status = 'published';
