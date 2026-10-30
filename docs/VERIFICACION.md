# Verificación del proyecto

Fecha: 30 de octubre de 2026.

| Comprobación                     | Resultado                                                                                                |
| -------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `npm test`                       | 28 pruebas aprobadas, incluidas las validaciones de horarios y reservas                                  |
| `npm run build`                  | Compilación correcta; advertencias no bloqueantes de las directivas de React Router al empaquetar la SPA |
| `npm audit --audit-level=high`   | 0 vulnerabilidades conocidas reportadas                                                                  |
| Inicio de Moleculer              | Correcto, en 127.0.0.1:3400                                                                              |
| Respuesta del frontend           | HTTP 200 en 127.0.0.1:5173                                                                               |
| Navegación de escritorio y móvil | Inicio, catálogo, login, registro y recuperación revisados                                               |
| Panel sin sesión                 | Redirige al login                                                                                        |
| Generación de correo local       | Verificada sin SMTP ni destinatarios reales                                                              |
| `.env` y buzón fuera de Git      | Comprobado mediante git check-ignore                                                                     |
| Servidor confirmado en Workbench | MySQL 8.0.46, usuario root@localhost; versión compatible                                                 |
| `npm run db:setup`               | Migraciones 001 y 002 aplicadas; cuenta de aplicación creada con EXECUTE                                 |
| `npm run db:check`               | Conexión y ejecución de procedimientos correctas con el usuario de la aplicación                         |
| `npm run test:integration`       | 26 pruebas aprobadas contra MySQL real en bases temporales independientes                                |
| `npm run db:seed`                | Superadministrador personal y tres cursos de ejemplo creados correctamente                               |
| Acceso con la cuenta personal    | Login y sesión persistente al recargar verificados en el navegador                                       |
| Panel con datos reales           | 3 cursos publicados, 1 administrador, 0 alumnos y 0 borradores                                           |
| Pantallas administrativas        | Cursos, filtro, formulario de edición, usuarios y bitácora revisados                                     |
| Panel en móvil                   | Navegación mediante menú y tablas sin desbordamiento horizontal de la página                             |
| Catálogo público con semillas    | Tres cursos visibles con títulos, descripciones, precios y acentos correctos                             |

Las pruebas verifican validaciones, llamadas parametrizadas, restricciones del repositorio y controles HTTP. La integración ejecutó los procedimientos contra MySQL 8.0.46 y comprobó las cargas de inyección SQL incluidas en la suite. Esto acredita los escenarios probados, sin constituir una auditoría completa de seguridad.

Se corrigió un fallo en el repositorio: un procedimiento sin SELECT devuelve un ResultSetHeader de MySQL, no una lista de resultados. Ahora se normaliza como una lista vacía y cuenta con una prueba de regresión.

Los escenarios de integración aprobados incluyen:

- Cuenta de aplicación con permiso EXECUTE y sin lectura directa de tablas.
- Cargas de inyección en autenticación, búsquedas y contenido; preservación de las tablas y de los valores como texto.
- Unicode, acentos, emojis y hashes bcrypt.
- Alta, publicación y actualización de cursos; rechazo de precios inválidos.
- Paginación, roles, dashboard y auditoría.
- Protección del último superadministrador y revocación de sesiones al cambiar permisos.
- Límites de intentos persistidos en MySQL.
- Enlaces de recuperación de un solo uso e invalidación del enlace anterior.
- Consumo simultáneo del mismo token desde dos conexiones: solo una operación se completa.
- Recorrido HTTP con persistencia real: registro, login, sesión, perfil, logout, correo local, recuperación, revocación de sesiones y acceso con la nueva contraseña.

La base y la cuenta temporales de la prueba se eliminan al finalizar. Las credenciales permanecen en `.env`, excluido de Git. El correo de prueba se guarda localmente y se elimina al terminar; no se envían mensajes a destinatarios reales.

Se ejecutaron las semillas con las credenciales personales configuradas en `.env`. La revisión visual confirmó el acceso como superadministrador, la persistencia de la sesión al recargar, los indicadores iniciales y las pantallas de cursos, usuarios y bitácora. El filtro de cursos encontró el curso de entrevistas y su formulario mostró correctamente los datos guardados. La revisión no modificó cursos ni permisos personales.

La bitácora inicial está vacía porque no se han realizado cambios administrativos en esta base. Los cursos de ejemplo también aparecen en el sitio público. La captura del dashboard se conserva localmente en `.local/previews/panel-admin.jpg`, fuera de Git y sin contraseñas.

## Segunda etapa: horarios, cupos y reservas

Migraciones 003, 004 y 005 aplicadas sin modificar las migraciones previas. La cuenta de aplicación conserva EXECUTE como acceso a los datos. Compilación y formato correctos; la auditoría de dependencias reportó cero vulnerabilidades conocidas.

Comprobaciones nuevas contra MySQL real:

- Veinte solicitudes simultáneas para tres lugares: tres apartados y diecisiete rechazos por falta de cupo.
- Reintentos del mismo alumno sin reservas duplicadas ni ampliación del vencimiento.
- Cancelación por el propietario y liberación inmediata de cupo; reserva y cancelación concurrentes.
- Apartados vencidos excluidos del cupo sin depender de una tarea programada.
- Fechas futuras, fin posterior al inicio, cupos positivos, duplicados y permisos.
- Protección de fechas y cupo con reservas vigentes o inscripciones confirmadas.
- Conservación histórica de precio, título y fechas incluso tras reprogramar un horario cuya reserva fue cancelada.
- Filtros, paginación, propiedad de los datos e inyección SQL.
- Recorrido HTTP: crear horario, consultar disponibilidad, apartar, listar y cancelar.

La sección pública del detalle de curso muestra los horarios y su estado vacío sin errores del navegador. La prueba visual del backoffice y los botones de reserva quedó pendiente: la herramienta de control de Chrome se detuvo al no poder identificar con certeza la URL de la ventana. No se crearon horarios de demostración ni apartados en la base personal durante esa revisión. Las pruebas automatizadas utilizaron recursos temporales que se eliminaron al finalizar.

El proyecto aún no procesa cobros. Las siguientes etapas están descritas en ROADMAP.md.
