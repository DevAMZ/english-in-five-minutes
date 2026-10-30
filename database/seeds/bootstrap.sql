-- Se ejecuta únicamente con la cuenta de migraciones, nunca con la del API.
-- @admin_* son parámetros de sesión configurados por scripts/database.mjs.
INSERT INTO users(first_name, last_name, email, password_hash, role)
SELECT @admin_first, @admin_last, @admin_email, @admin_hash, 'superadmin'
WHERE NOT EXISTS(SELECT 1 FROM users WHERE role = 'superadmin');

SET @actor = (SELECT id FROM users WHERE role = 'superadmin' ORDER BY id LIMIT 1);
INSERT INTO courses(slug, title, summary, description, price, level, status, created_by)
SELECT 'ingles-desde-cero', 'Tu primer paso en inglés',
  'Construye una base sólida y empieza a comunicarte con confianza.',
  'Aprende a presentarte, hablar de tu día y desenvolverte en conversaciones cotidianas. Una ruta para empezar desde cero con objetivos claros y práctica constante.',
  1299.00, 'beginner', 'published', @actor
WHERE NOT EXISTS(SELECT 1 FROM courses WHERE slug = 'ingles-desde-cero');

INSERT INTO courses(slug, title, summary, description, price, level, status, created_by)
SELECT 'ingles-entrevistas', 'Tu próxima entrevista, en inglés',
  'Prepárate para contar tu experiencia y mostrar lo que sabes.',
  'Practica preguntas habituales, vocabulario profesional y formas de presentar tus proyectos. Desarrolla claridad para explicar tu experiencia en una entrevista en inglés.',
  1899.00, 'intermediate', 'published', @actor
WHERE NOT EXISTS(SELECT 1 FROM courses WHERE slug = 'ingles-entrevistas');

INSERT INTO courses(slug, title, summary, description, price, level, status, created_by)
SELECT 'conversaciones-reales', 'Conversaciones que abren puertas',
  'Convierte lo que ya sabes en conversaciones naturales.',
  'Desarrolla fluidez con situaciones profesionales y cotidianas. Trabaja comprensión, vocabulario y expresión para participar con mayor seguridad en conversaciones reales.',
  1599.00, 'intermediate', 'published', @actor
WHERE NOT EXISTS(SELECT 1 FROM courses WHERE slug = 'conversaciones-reales');
