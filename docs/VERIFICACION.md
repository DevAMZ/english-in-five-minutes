# Verificación de la primera entrega

Fecha: 30 de octubre de 2026.

| Comprobación                     | Resultado                                                                                                |
| -------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `npm test`                       | 23 pruebas aprobadas, incluida la regresión de procedimientos sin SELECT                                 |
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
| `npm run test:integration`       | 13 pruebas aprobadas contra MySQL real en una base temporal independiente                                |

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

Para habilitar el superadministrador personal y los cursos de ejemplo en la base de la aplicación, aún falta completar BOOTSTRAP_ADMIN_EMAIL y BOOTSTRAP_ADMIN_PASSWORD en apps/api/.env y ejecutar npm run db:seed. El recorrido visual del panel con esa cuenta personal queda pendiente.

El proyecto no tiene aún integración de cobros ni inscripciones. Las siguientes etapas están descritas en ROADMAP.md.
