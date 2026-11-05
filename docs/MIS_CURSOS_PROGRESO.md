# Mis cursos, contenido y progreso

## Uso

- El alumno entra en **Mis cursos** desde el menú o **Mi espacio** y abre su aula. Puede leer las lecciones publicadas, reproducir un video de YouTube/Vimeo si existe y marcar cada lección como completada o pendiente. El avance se conserva al recargar.
- El administrador entra en **Administración → Contenido de cursos**, selecciona el curso y crea sus módulos y lecciones. Cada elemento tiene orden y estado: borrador, publicado o archivado. La vista previa permite revisar también el contenido que aún no ve el alumno.
- Un curso sin lecciones publicadas muestra **Contenido en preparación** y 0 %. No se crean inscripciones ni pagos ficticios en la base personal para mostrar contenido de ejemplo.

## Reglas aprobadas

1. Solo una cuenta activa con inscripción confirmada y pago validado puede acceder. Apartados, pagos pendientes, fallidos o en revisión no habilitan el aula.
2. El acceso comienza al confirmar el pago, aunque el horario aún no inicie, y no caduca por finalizar la clase. Cambiar las fechas o desactivar la venta del curso no borra el aprendizaje adquirido.
3. Un reembolso suspende el acceso de esa compra y conserva el historial. Otra compra válida del mismo curso mantiene el acceso y recupera el progreso existente. Las reasignaciones resueltas usan la inscripción de destino.
4. Los títulos tienen entre 3 y 120 caracteres. El orden es un entero positivo y único dentro de cada curso o módulo, incluidos los elementos archivados. Un elemento conserva su curso/módulo de origen al editarlo.
5. Una lección publicada necesita al menos 20 caracteres de contenido o un enlace HTTPS válido de YouTube/Vimeo. El texto admite hasta 10,000 caracteres. Los videos permanecen en su proveedor externo.
6. Administradores y superadministradores pueden editar y previsualizar borradores. Los alumnos únicamente ven módulos y lecciones publicados de sus cursos elegibles.
7. Las lecciones pueden completarse en cualquier orden y desmarcarse. Repetir una petición no duplica el avance ni la auditoría. El cliente nunca decide el usuario ni el porcentaje.
8. Editar contenido conserva el progreso. Publicar una lección nueva recalcula el porcentaje; archivar la excluye del cálculo sin borrar su historial. Republicarla recupera su estado anterior. Con cero lecciones publicadas, el avance es 0 %.
9. Las listas se filtran y paginan, con máximo 100 registros por solicitud. El texto completo solo se entrega al abrir una lección autorizada.

El porcentaje es el entero inferior de `lecciones completadas publicadas × 100 / lecciones publicadas`, contando únicamente los módulos publicados. Por ejemplo, 1 de 3 representa 33 %. No certifica asistencia ni visualización real de un video: es el avance que declara el alumno.

## Persistencia y seguridad

Las migraciones nuevas `017_learning_schema.sql` y `018_learning_procedures.sql` incorporan tres tablas con identificadores INT y texto utf8mb4, dos vistas y nueve procedimientos. La cuenta de ejecución conserva únicamente EXECUTE. Los servicios utilizan la lista cerrada de procedimientos y parámetros; no añaden consultas directas ni SQL dinámico.

`learning_entitlements` deriva el acceso de las inscripciones, pagos y resoluciones existentes; no copia un permiso permanente que pueda quedar desactualizado tras una devolución. `learning_visible_lessons` centraliza la selección de contenido publicado. Los procedimientos administrativos vuelven a comprobar el rol y los de alumno comprueban el acceso antes de devolver contenido o guardar progreso.

Las modificaciones se ejecutan en transacciones. Guardar progreso bloquea la inscripción y el contenido relevantes; la clave `(user_id, lesson_id)` evita duplicados concurrentes. Los cambios efectivos se registran en la bitácora. No se permite borrar módulos, lecciones ni progreso desde esta interfaz.

El cuerpo de una lección se presenta como texto de React, conservando acentos y emojis sin ejecutar HTML. El servidor valida y normaliza las URL y construye el reproductor únicamente para los proveedores permitidos; no descarga direcciones proporcionadas por el administrador. La disponibilidad del video y su permiso de inserción dependen del proveedor y del propietario del video.

## API

Todas estas rutas están bajo `/api` y requieren sesión; las rutas `admin` además exigen rol administrativo.

| Método y ruta                                   | Función                                      |
| ----------------------------------------------- | -------------------------------------------- |
| GET `/learning/courses`                         | Cursos propios elegibles y avance            |
| GET `/learning/courses/:courseId`               | Resumen y progreso del curso                 |
| GET `/learning/courses/:courseId/modules`       | Módulos publicados, paginados                |
| GET `/learning/modules/:moduleId/lessons`       | Metadatos de lecciones publicadas, paginados |
| GET `/learning/lessons/:lessonId`               | Contenido de una lección autorizada          |
| PUT `/learning/lessons/:lessonId/progress`      | `{ "completed": true }` o false              |
| GET `/admin/learning/courses/:courseId`         | Resumen de vista previa                      |
| GET `/admin/learning/courses/:courseId/modules` | Módulos de cualquier estado                  |
| GET `/admin/learning/modules/:moduleId/lessons` | Lecciones de cualquier estado                |
| GET `/admin/learning/lessons/:lessonId`         | Contenido completo de vista previa           |
| POST `/admin/learning/modules`                  | Crear/editar módulo                          |
| POST `/admin/learning/lessons`                  | Crear/editar lección                         |

Las listas aceptan `search`, `page` y `limit`; las listas administrativas de contenido también `status`. Para editar se envía el mismo identificador; para crear se omite o se usa null. Las peticiones no aceptan campos adicionales para suplantar identidades o modificar porcentajes.

## Verificación

Suite local: **84 pruebas unitarias/HTTP y 82 de integración**, todas aprobadas. También pasaron las **82 pruebas de integración en Aiven MySQL 8.4.11**. Las diez pruebas nuevas de integración usan MySQL real en bases temporales con cuentas limitadas a EXECUTE. Cubren permisos, contenido no publicado, pagos pendientes/en revisión, reembolsos y compras alternativas, reasignaciones, cambios de publicación, preservación del historial, porcentajes, UTF-8, filtros literales e intentos de inyección SQL.

La prueba concurrente envía veinte solicitudes para completar la misma lección: queda un único registro de progreso y un único evento de cambio. El recorrido HTTP comprueba sesión, acceso por inscripción, edición administrativa, vista previa, rechazo de identidades manipuladas y de origen ajeno.

La revisión de navegador usó cuentas y datos ficticios en una base temporal independiente: aula, avance al completar y desmarcar, persistencia al recargar, creación de módulos y lecciones, rechazo de publicación vacía, publicación válida, vista previa de borradores y contenido visible al alumno. El aula y el panel se adaptaron a móvil sin desbordamiento horizontal. Las comprobaciones no generaron cargos ni envíos de correo externos; los entornos temporales y sus cuentas de MySQL se eliminaron al terminar.

Compilación y formato correctos; auditoría de dependencias de producción sin vulnerabilidades reportadas. Las migraciones 017 y 018 ya están aplicadas en las bases personal local y Aiven, con `db:check` correcto en ambas. No se volvieron a ejecutar semillas ni se cambiaron contraseñas o cuentas personales.

## Actualización de entornos

Aplicar primero las migraciones con `npm run db:setup` y `npm run db:setup:aiven`, sin volver a sembrar ni cambiar contraseñas. Verificar ambas conexiones. Publicar el API con sus nuevas rutas antes de publicar el frontend en Netlify. La configuración privada y el secreto del proxy existentes se conservan; este módulo no necesita claves nuevas.

## Publicación verificada

La revisión `a7158ebe3e01` quedó activa en Alwaysdata y Netlify el 4 de noviembre de 2026. Las 84 pruebas unitarias/HTTP también pasaron en Alwaysdata con Node.js 24.22.1 antes de activar la versión. Un proceso temporal con la configuración remota real comprobó MySQL, catálogo, procedimientos nuevos, permisos y conservación de Openpay sandbox; se cerró al terminar.

Después del reinicio realizado por el usuario, las rutas de aprendizaje respondieron HTTP 401 sin sesión tanto directamente como mediante el proxy firmado de Netlify. Se verificaron salud con MySQL conectado, catálogo de tres cursos, rechazo de origen ajeno y protección del webhook. El frontend entrega el bundle nuevo y `/mis-cursos` redirige al login en el navegador cuando no hay sesión.

El recorrido autenticado de alumno y administrador se comprobó en el entorno temporal; no se utilizó la cuenta personal del usuario para esta comprobación publicada. En ese momento los cursos existentes mostraban contenido en preparación. Posteriormente se cargó el contenido de ejemplo descrito a continuación.

## Contenido de ejemplo cargado

El 4 de noviembre de 2026 se cargaron, a petición del usuario, **dos módulos y seis lecciones publicadas por curso** en las bases local y Aiven: seis módulos y dieciocho lecciones en cada entorno.

| Curso                            | Módulos                                                         |
| -------------------------------- | --------------------------------------------------------------- |
| Tu primer paso en inglés         | Tu primer hello; Inglés en tu día a día                         |
| Tu próxima entrevista, en inglés | Cuenta tu experiencia; Practica tu entrevista                   |
| Conversaciones que abren puertas | Conecta en situaciones cotidianas; Conversaciones en el trabajo |

Las lecciones contienen material original de demostración: objetivo, frases y diálogos en inglés con explicaciones en español y un reto de cinco minutos. Son lecciones de texto; no dependen de videos externos ni añaden evaluaciones automáticas. Se pueden editar o archivar desde **Administración → Contenido de cursos**.

La carga es opcional; no se ejecuta al iniciar el servidor, migrar o volver a sembrar las cuentas. Para revisar el plan sin escrituras:

```powershell
node apps/api/scripts/learning-demo.mjs
node apps/api/scripts/learning-demo.mjs --aiven
```

Para cargar:

```powershell
npm run db:seed:learning
npm run db:seed:learning:aiven
```

El comando utiliza el correo del administrador existente configurado en `BOOTSTRAP_ADMIN_EMAIL` del `.env` elegido, verifica su rol activo y trabaja con la cuenta limitada mediante procedimientos parametrizados. No usa la contraseña del administrador ni crea una sesión. Selecciona explícitamente `.env` o `.env.aiven`; no muestra claves ni necesita credenciales de migraciones.

Los cursos se buscan por sus tres slugs conocidos. Los elementos existentes se reconocen por posición y título; se conservan sus textos, estados y progreso. Un conflicto de título en una posición ocupada se informa sin reemplazar el elemento. Cada guardado confirma su propia transacción; si una ejecución se interrumpe, puede repetirse para completar los elementos que falten, siempre que sus posiciones y títulos se conserven.

Se comprobaron las dieciocho lecciones completas en cada base mediante los procedimientos de lectura: títulos, orden, estado y cuerpo exacto, incluidos acentos, apóstrofos y emojis. La segunda ejecución en ambos entornos creó cero módulos y cero lecciones, y reconoció los seis módulos y dieciocho lecciones existentes. No cambió pagos, inscripciones ni cuentas.

Para probar con su cuenta, el usuario eligió crear personalmente el horario desde el panel. Al verificar la carga no había horarios activos ni inscripciones elegibles en su cuenta de Aiven. Tras crear un horario futuro, puede apartar desde la ficha pública del curso y completar el checkout sandbox; después aparecerá en **Mis cursos**. Crear contenido por sí solo no sustituye la inscripción confirmada. Con seis lecciones, el avance mostrado pasa por 0 %, 16 %, 33 %, 50 %, 66 %, 83 % y 100 %.

El contenido se publica directamente en la base; basta recargar la pantalla. No requiere reiniciar Alwaysdata ni desplegar otra vez Netlify.
