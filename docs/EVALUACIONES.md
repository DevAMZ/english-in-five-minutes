# Evaluaciones por curso

Implementación local, sin publicaciones ni modificaciones a Netlify, Alwaysdata o Aiven.

## Recorrido

1. Administración → **Evaluaciones** (`/admin/evaluaciones`): buscar un curso y preparar su evaluación final. Se guarda completa, como borrador o publicada.
2. El editor permite hasta 50 preguntas y entre dos y seis opciones por pregunta. Son límites técnicos para mantener acotados el formulario, la instantánea y la petición JSON (50,000 bytes para las preguntas; el gateway mantiene su límite de 64 KB).
3. Cada pregunta tiene exactamente una opción correcta y una explicación. Los formularios usan MUI y el mismo esquema Zod de `shared/assessments.mjs` que valida el backend, sin avisos nativos del navegador.
4. Alumno → **Mis cursos** → abrir el aula → **Ver mi evaluación**. Es necesaria una inscripción confirmada y pagada, y completar todas las lecciones publicadas. Un curso sin lecciones publicadas aún no desbloquea la evaluación.
5. Al iniciar se consume uno de los tres intentos del alumno para ese curso. Si ya hay uno abierto se retoma, sin crear otro ni reiniciar el límite. Las selecciones se conservan en la pantalla mientras permanezca abierta; se envían juntas al entregar, no se guardan al recargar.
6. Al entregar todas las respuestas, MySQL calcula la nota y aplica el umbral de 80 % con la proporción exacta de aciertos; el porcentaje mostrado se redondea a dos decimales. Se muestra la revisión con respuestas correctas y explicaciones.

Editar, retirar a borrador o volver a publicar no reinicia los tres intentos ni altera la instantánea de uno ya iniciado. Los intentos abiertos conservan su contenido y se pueden entregar aunque la evaluación se retire a borrador. Las lecturas y entregas siguen comprobando la inscripción vigente y que la cuenta esté activa.

## Contrato HTTP

Las rutas se añaden al gateway existente. La sesión se obtiene de la cookie; el cliente no puede elegir el usuario, el límite, el umbral ni enviar la calificación.

| Método y ruta bajo `/api`                                    | Uso                                                                                                                    |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `GET /admin/learning/courses/:courseId/assessment`           | Administrador: editor completo o `assessment: null`.                                                                   |
| `PUT /admin/learning/courses/:courseId/assessment`           | Administrador: guardar `{revision, title, status, questions}`. La revisión evita sobrescribir una edición concurrente. |
| `GET /learning/courses/:courseId/assessment?page=1&limit=10` | Alumno inscrito: disponibilidad, progreso, contador e historial paginado.                                              |
| `POST /learning/courses/:courseId/assessment/attempts`       | Iniciar o retomar un intento, con cuerpo `{}`.                                                                         |
| `GET /learning/assessment-attempts/:attemptId`               | Leer un intento propio. Sin soluciones ni explicaciones antes de entregarlo.                                           |
| `POST /learning/assessment-attempts/:attemptId/submit`       | Entregar `{answers: [{questionId, optionIndex}]}`. Los índices de opción empiezan en cero.                             |

Pregunta de administración:

```json
{
  "prompt": "¿Cómo te presentas en inglés?",
  "options": ["My name is Ana.", "Good night."],
  "correctIndex": 0,
  "explanation": "Usamos «My name is» para decir nuestro nombre. ✨"
}
```

Todas las operaciones usan procedimientos almacenados parametrizados y el usuario de aplicación con `EXECUTE`. Las nuevas migraciones son `021_assessments_schema.sql` y `022_assessments_procedures.sql`; no se cambian migraciones anteriores. Los identificadores son `INT`.

El bloqueo exclusivo de la fila del curso se adquiere antes de la autorización SQL dentro de las escrituras. Esto serializa inicio, entrega y edición sin convertir bloqueos compartidos del curso en exclusivos de forma simultánea. La clave única del número de intento y las transacciones refuerzan la consistencia. Una entrega repetida devuelve el resultado cerrado y no genera otro evento de bitácora.

Los errores mantienen el contrato existente: `401` sin sesión, `403` sin rol o inscripción, `404` por intento ajeno o inexistente, `409` por bloqueo de progreso, falta de publicación, revisión obsoleta o límite de intentos, y `422` por datos inválidos.

## Verificación local

```powershell
npm test
npm run test:web
npm run test:integration:local
npm run build
```

La integración crea y elimina bases y cuentas aleatorias `eifm_test_*`, con todas las migraciones, permisos de ejecución y MySQL real. El lanzador local bloquea HTTP externo. No realiza pagos externos, envíos de correo ni publicaciones.

Cobertura específica: roles, inscripción y revocación; progreso y borradores; UTF-8 e inyección SQL; límite de tres intentos; reanudación; calificación; validación de respuestas completas; instantáneas; edición obsoleta; aperturas y entregas concurrentes; contrato HTTP sin filtración de soluciones y formularios MUI.

Verificado en local el 19 de noviembre de 2026: **93 pruebas de API, 119 de integración con MySQL y 22 de interfaz**, todas aprobadas, y compilación de Vite correcta. La suite de interfaz limita la concurrencia a dos procesos y admite hasta 45 segundos por prueba para las interacciones de MUI en jsdom; se conservan las comprobaciones de permisos, formularios, calendario, menú y checkout.

También se comprobó en el navegador el guardado administrativo y el recorrido del alumno con datos temporales: bloqueo de una entrega vacía, cuatro aciertos de cinco (80 %), revisión y recuperación del resultado después de recargar, sin errores de consola. Editor y resultados se revisaron a 390 px sin desbordamiento horizontal. Se eliminaron las bases y cuentas temporales y se aplicaron las dos migraciones en la base local habitual. El API local respondió `200` en salud y `401` en evaluaciones sin sesión, como corresponde.

Para instalar las tablas en tu base habitual, usa `npm run db:setup` **solo con `DB_HOST` local** y después `npm run dev`. Se pueden crear evaluaciones desde el editor con la cuenta administrativa.

## Evaluaciones de ejemplo

```powershell
npm run db:preview:assessments
npm run db:seed:assessments
```

La vista previa no escribe datos. La carga usa `apps/api/.env`, exige MySQL local y un administrador activo identificado por `BOOTSTRAP_ADMIN_EMAIL`. No admite la opción `--aiven` ni un entorno de producción. Consulta los cursos en páginas de 50 y realiza todas las operaciones mediante procedimientos almacenados parametrizados.

Cada curso sin evaluación recibe cinco preguntas publicadas, con cuatro opciones y una explicación. Los tres cursos iniciales tienen contenido específico: saludos, presentación y hábitos; experiencia y entrevistas; peticiones, horarios y conversaciones de trabajo. Para cursos personalizados se ofrece práctica general de inglés. El contenido original está en `database/seeds/assessment-demo.mjs`.

La carga conserva cualquier evaluación existente, incluidos los borradores y las ediciones concurrentes. No restablece intentos, inscripciones ni progreso. Volver a ejecutar el comando no reemplaza preguntas.

El 19 de noviembre de 2026 se cargaron tres evaluaciones (15 preguntas) en la base local habitual y una segunda ejecución conservó las tres sin cambios. Se probó el recorrido con una cuenta temporal y copias de esos mismos cursos y lecciones en otra base local: bloqueo inicial con 0/6 lecciones, progreso de 50 % y 100 %, desbloqueo, reanudación del intento sin gastar otro, validación de entrega vacía, primer resultado de 60 % no aprobado y segundo de 80 % aprobado. Ambos resultados persistieron después de recargar, sin errores de consola. La base temporal y sus cuentas se eliminaron al finalizar; los ejemplos permanecen en la base local habitual.

Cuando se autorice una publicación futura, el paquete del API debe incluir también `shared/assessments.mjs`, conservando su ruta relativa desde la raíz del repositorio.
