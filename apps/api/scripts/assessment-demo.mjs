import { fileURLToPath } from 'node:url';
import { demoQuestions } from '../../../database/seeds/assessment-demo.mjs';

const options = process.argv.slice(2);
if (options.some((option) => option !== '--apply'))
  throw new Error('Utiliza --apply para cargar. Este comando solo admite MySQL local.');
process.env.API_ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url));
const { config } = await import('../src/config.js');
if (config.production || !['127.0.0.1', 'localhost', '::1'].includes(config.db.host))
  throw new Error(
    'Carga cancelada: las evaluaciones de ejemplo solo se cargan en desarrollo y MySQL local.',
  );
const { validate } = await import('../src/validators/index.js');
const { assessmentSaveSchema } = await import('../src/validators/assessments.js');
const { createDatabasePool } = await import('../src/repositories/pool.js');
const { executeProcedure, first } = await import('../src/repositories/procedures.js');
const pool = createDatabasePool(config.db);
const call = (name, params) => executeProcedure(pool, name, params);
const apply = options.includes('--apply');
try {
  const actor = first(await call('sp_auth_find', [process.env.BOOTSTRAP_ADMIN_EMAIL || '']));
  if (!actor?.active || !['admin', 'superadmin'].includes(actor.role))
    throw new Error('BOOTSTRAP_ADMIN_EMAIL debe identificar un administrador local activo.');
  console.log(
    `Evaluaciones de ejemplo · MySQL local · ${apply ? 'carga' : 'vista previa sin escrituras'}`,
  );
  const totals = { courses: 0, created: 0, preserved: 0, planned: 0 };
  let page = 1,
    total = 0;
  do {
    const sets = await call('sp_courses_list', [false, actor.id, '', page, 50]);
    total = Number(sets[1][0].total);
    for (const course of sets[0]) {
      totals.courses++;
      if (first(await call('sp_assessment_admin_get', [actor.id, course.id]))) {
        totals.preserved++;
        console.log(`Conservada: ${course.title}.`);
        continue;
      }
      const data = validate(assessmentSaveSchema, {
        courseId: course.id,
        revision: 0,
        title: 'Evaluación final de práctica ✨',
        status: 'published',
        questions: demoQuestions(course.slug),
      });
      if (apply) {
        try {
          await call('sp_assessment_save', [
            actor.id,
            data.courseId,
            0,
            data.title,
            data.status,
            JSON.stringify(data.questions),
          ]);
          totals.created++;
        } catch (error) {
          if (error.sqlMessage !== 'ASSESSMENT_CHANGED') throw error;
          totals.preserved++;
          console.log(`Conservada una edición concurrente: ${course.title}.`);
          continue;
        }
      } else totals.planned++;
      console.log(
        `${apply ? 'Creada' : 'Preparada'}: ${course.title} · ${data.questions.length} preguntas.`,
      );
    }
    page++;
  } while ((page - 1) * 50 < total);
  console.log(JSON.stringify(totals));
} catch (error) {
  console.error(
    error.sqlMessage && /^[A-Z_]+$/.test(error.sqlMessage)
      ? error.sqlMessage
      : error instanceof Error && !error.code
        ? error.message
        : 'No se pudo cargar el contenido. Revisa la conexión local y los permisos.',
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
