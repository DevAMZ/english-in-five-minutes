CREATE TABLE course_assessments (
  course_id INT NOT NULL PRIMARY KEY,
  title VARCHAR(120) NOT NULL,
  status ENUM('draft','published') NOT NULL DEFAULT 'draft',
  revision INT NOT NULL,
  questions JSON NOT NULL,
  updated_by INT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_assessment_course FOREIGN KEY(course_id) REFERENCES courses(id),
  CONSTRAINT fk_assessment_editor FOREIGN KEY(updated_by) REFERENCES users(id),
  CONSTRAINT ck_assessment_title CHECK(CHAR_LENGTH(TRIM(title)) BETWEEN 3 AND 120),
  CONSTRAINT ck_assessment_revision CHECK(revision > 0),
  CONSTRAINT ck_assessment_questions CHECK(JSON_TYPE(questions) = 'ARRAY' AND JSON_LENGTH(questions) BETWEEN 1 AND 50)
) ENGINE=InnoDB;

CREATE TABLE assessment_attempts (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  course_id INT NOT NULL,
  user_id INT NOT NULL,
  attempt_number INT NOT NULL,
  assessment_revision INT NOT NULL,
  title_snapshot VARCHAR(120) NOT NULL,
  questions_snapshot JSON NOT NULL,
  total_questions INT NOT NULL,
  answers JSON NULL,
  correct_count INT NULL,
  score_percent DECIMAL(5,2) NULL,
  passed BOOLEAN NULL,
  started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  submitted_at DATETIME NULL,
  UNIQUE KEY uq_assessment_attempt(course_id, user_id, attempt_number),
  KEY ix_assessment_history(user_id, course_id, id),
  CONSTRAINT fk_attempt_course FOREIGN KEY(course_id) REFERENCES courses(id),
  CONSTRAINT fk_attempt_user FOREIGN KEY(user_id) REFERENCES users(id),
  CONSTRAINT ck_attempt_number CHECK(attempt_number BETWEEN 1 AND 3),
  CONSTRAINT ck_attempt_questions CHECK(total_questions BETWEEN 1 AND 50 AND JSON_TYPE(questions_snapshot) = 'ARRAY' AND JSON_LENGTH(questions_snapshot) = total_questions),
  CONSTRAINT ck_attempt_result CHECK(
    (submitted_at IS NULL AND answers IS NULL AND correct_count IS NULL AND score_percent IS NULL AND passed IS NULL)
    OR (submitted_at IS NOT NULL AND answers IS NOT NULL AND correct_count IS NOT NULL AND score_percent IS NOT NULL AND passed IS NOT NULL
      AND correct_count BETWEEN 0 AND total_questions AND score_percent BETWEEN 0 AND 100 AND passed IN (0,1)))
) ENGINE=InnoDB;
