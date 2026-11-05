import { fileURLToPath } from 'node:url';
import { learningDemo } from '../../../database/seeds/learning-demo.mjs';

// Selecciona explícitamente el entorno antes de importar la configuración de conexión.
const options = new Set(process.argv.slice(2));
if ([...options].some((option) => !['--aiven', '--apply'].includes(option))) {
  throw new Error('Utiliza --apply para cargar y --aiven para seleccionar el entorno remoto.');
}
process.env.API_ENV_FILE = fileURLToPath(
  new URL(options.has('--aiven') ? '../.env.aiven' : '../.env', import.meta.url),
);
const { config } = await import('../src/config.js');
const { validate } = await import('../src/validators/index.js');
const { moduleSaveSchema, lessonSaveSchema } = await import('../src/validators/learning.js');
const { createDatabasePool } = await import('../src/repositories/pool.js');
const { executeProcedure, first } = await import('../src/repositories/procedures.js');
const apply = options.has('--apply');
const pool = createDatabasePool(config.db);
const call = (name, params) => executeProcedure(pool, name, params);

try {
  const actor = first(await call('sp_auth_find', [process.env.BOOTSTRAP_ADMIN_EMAIL || '']));
  if (!actor?.active || !['admin', 'superadmin'].includes(actor.role))
    throw new Error('BOOTSTRAP_ADMIN_EMAIL debe identificar un administrador activo existente.');
  console.log(
    `Contenido de ejemplo · ${options.has('--aiven') ? 'Aiven' : 'local'} · ${apply ? 'carga' : 'vista previa sin escrituras'}`,
  );
  const totals = {
    modulesCreated: 0,
    lessonsCreated: 0,
    modulesExisting: 0,
    lessonsExisting: 0,
    conflicts: 0,
  };
  for (const sample of learningDemo) {
    const course = first(await call('sp_course_get', [sample.slug]));
    if (!course) {
      console.log(`Omitido: no se encontró el curso publicado ${sample.slug}.`);
      totals.conflicts++;
      continue;
    }
    console.log(course.title);
    const [existingModules] = await call('sp_learning_modules', [
      actor.id,
      course.id,
      true,
      '',
      '',
      1,
      100,
    ]);
    for (const [moduleIndex, sampleModule] of sample.modules.entries()) {
      const fields = validate(moduleSaveSchema, {
        courseId: course.id,
        title: sampleModule.title,
        position: moduleIndex + 1,
        status: 'published',
      });
      let module = existingModules.find((item) => item.position === fields.position);
      if (module && module.title !== fields.title) {
        console.log(
          `  Conservado el módulo existente en el orden ${fields.position}; no se reemplazó.`,
        );
        totals.conflicts++;
        continue;
      }
      if (module) totals.modulesExisting++;
      else if (apply) {
        module = first(
          await call('sp_learning_module_save', [
            actor.id,
            null,
            fields.courseId,
            fields.title,
            fields.position,
            fields.status,
          ]),
        );
        totals.modulesCreated++;
      }
      console.log(`  ${fields.position}. ${fields.title}${module && !apply ? ' (existente)' : ''}`);
      const existingLessons = module
        ? (await call('sp_learning_lessons', [actor.id, module.id, true, '', '', 1, 100]))[0]
        : [];
      for (const [lessonIndex, sampleLesson] of sampleModule.lessons.entries()) {
        const lesson = validate(lessonSaveSchema, {
          moduleId: module?.id || 1,
          title: sampleLesson.title,
          position: lessonIndex + 1,
          content: sampleLesson.content,
          videoUrl: '',
          status: 'published',
        });
        const existing = existingLessons.find((item) => item.position === lesson.position);
        if (existing) {
          if (existing.title !== lesson.title) {
            console.log(
              `    Conservada la lección existente en el orden ${lesson.position}; no se reemplazó.`,
            );
            totals.conflicts++;
          } else totals.lessonsExisting++;
          continue;
        }
        if (apply) {
          await call('sp_learning_lesson_save', [
            actor.id,
            null,
            module.id,
            lesson.title,
            lesson.position,
            lesson.content,
            lesson.videoUrl,
            lesson.status,
          ]);
          totals.lessonsCreated++;
        }
        console.log(`    ${lesson.position}. ${lesson.title}`);
      }
    }
  }
  console.log(JSON.stringify(totals));
  if (totals.conflicts) process.exitCode = 1;
} catch (error) {
  console.error(
    error.sqlMessage && /^[A-Z_]+$/.test(error.sqlMessage)
      ? error.sqlMessage
      : error instanceof Error && !error.code
        ? error.message
        : 'No se pudo cargar el contenido. Revisa la conexión y los permisos.',
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
