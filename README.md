# English in Five Minutes

Plataforma personal de cursos de inglés con React JSX, Node.js, Moleculer y MySQL. Incluye autenticación, administración, catálogo, horarios, reservas, checkout personalizado de Openpay en sandbox, aula de lecciones y progreso persistente.

La rama local de evaluaciones añade una evaluación final por curso, tres intentos, aprobación con 80 %, preguntas conservadas por intento y revisión de resultados. Consulta [evaluaciones, contrato y pruebas locales](docs/EVALUACIONES.md). Esta función aún no se ha publicado.

Incluye constancias y comprobantes con PDFKit, descarga y correo con adjuntos. Consulta [reglas y verificaciones de documentos](docs/DOCUMENTOS_PDF.md). Para actualizar el sitio, sigue [la guía de publicación de evaluaciones y PDF](docs/PUBLICAR_EVALUACIONES_PDF.md): GitHub, Aiven, Alwaysdata y una publicación controlada en Netlify. El [resumen de continuidad](docs/CONTINUIDAD_PROYECTO.md) conserva el estado local y las decisiones del usuario.

La interfaz utiliza Material UI, calendarios en español y validación de formularios con Zod. Consulta [la guía del diseño y sus pruebas locales](docs/DISENO_MUI.md).

## Requisitos

- Node.js 22.12 o posterior.
- MySQL **Server** 8.0.16 o posterior. Workbench es el cliente; tenerlo instalado no significa que el servidor esté iniciado.
- Git.
- Una cuenta Gmail con contraseña de aplicación para enviar recuperaciones a otros destinatarios sin comprar dominio. El transporte `file` queda disponible para pruebas sin envíos externos; Resend sigue como alternativa opcional.

## Preparación

Desde PowerShell:

```powershell
Set-Location 'C:\Users\alexb\Documents\MyPersonalProject'
npm install
npm run setup
```

El comando `setup` crea los `.env` que falten sin sobrescribir archivos existentes. Genera una contraseña aleatoria para el nuevo usuario de aplicación. Los `.env`, correos, dependencias y archivos compilados están excluidos de Git.

Sigue [la guía de MySQL y correo](docs/CONFIGURACION_LOCAL.md) para completar `apps/api/.env`. Después:

```powershell
npm run db:setup
npm run db:check
npm run db:seed
npm run dev
```

Abre **http://127.0.0.1:5173**. El API escucha en **http://127.0.0.1:3400**. Utiliza `127.0.0.1` en el navegador: la configuración del origen debe coincidir exactamente para proteger las operaciones de escritura.

`db:setup` crea la base independiente `english_in_five_minutes`, aplica migraciones y crea una cuenta con permiso `EXECUTE`. `db:seed` crea el primer superadministrador y tres cursos de ejemplo; conserva las cuentas existentes. La base de datos del proyecto anterior no se utiliza.

## Estructura

```text
apps/web/src/          React JSX: componentes, layouts y funcionalidades
apps/api/src/          Servicios Moleculer, validaciones y repositorios
database/migrations/  Tablas y procedimientos almacenados versionados
database/seeds/       Superadministrador inicial y cursos de ejemplo
docs/                 Configuración, arquitectura y siguientes etapas
scripts/              Preparación del entorno
```

## Comandos

| Comando                    | Función                                                                          |
| -------------------------- | -------------------------------------------------------------------------------- |
| `npm run dev`              | Arranca el frontend y el API                                                     |
| `npm run build`            | Compila React para producción                                                    |
| `npm start`                | Arranca únicamente el backend                                                    |
| `npm run db:setup`         | Aplica las migraciones SQL                                                       |
| `npm run db:check`         | Comprueba la cuenta de aplicación                                                |
| `npm run db:seed`          | Prepara el superadministrador y los cursos                                       |
| `npm run mail:inbox`       | Muestra los enlaces de los últimos correos locales                               |
| `npm run mail:check`       | Comprueba la configuración del transporte sin mostrar la clave ni enviar correos |
| `npm run mail:verify`      | Comprueba la conexión y autenticación SMTP sin enviar mensajes                   |
| `npm run google:check`     | Revisa el ID público y el origen del acceso con Google                           |
| `npm test`                 | Pruebas de validación, parametrización, permisos y gateway HTTP                  |
| `npm run test:integration` | Pruebas con MySQL real en una base temporal independiente                        |

La prueba de integración necesita las credenciales administrativas de desarrollo. Crea y elimina exclusivamente una base y una cuenta `eifm_test_<identificador aleatorio>`. No ejecuta pruebas destructivas sobre la base de la aplicación.

Para verificar pagos sin contactar servicios externos, usa `npm run test:payments:local`. Para toda la integración con la misma protección, usa `npm run test:integration:local`. Ambos exigen MySQL local y bloquean peticiones HTTP externas y redirecciones; no publican en Netlify. Consulta [los escenarios y el alcance de las pruebas locales](docs/PRUEBAS_PAGOS_LOCALES.md).

## Estado y alcance

- Implementado: registro de alumnos; login con bcrypt; sesiones revocables con cookies HttpOnly; recuperación con token de un solo uso; perfil; roles; gestión de usuarios; cursos en borrador, publicados e inactivos; catálogo; filtros y paginación; dashboard; bitácora; horarios, cupos y apartados de 15 minutos con cancelación e historial.
- Implementado en sandbox: checkout React propio, Openpay.js y antifraude, 3D Secure, confirmación de inscripciones, órdenes durables, conciliación, webhook autenticado, historial del alumno, pagos administrativos y comprobantes imprimibles. Los cobros de producción permanecen deshabilitados.
- Implementada la resolución de revisiones: reasignación con cupo, precio e historial conservados; reembolso total sandbox por superadministrador; motivo, responsable y fechas; una resolución durable por pago.
- Correo con Gmail por SMTP cifrado, remitente derivado de la cuenta, comprobación de conexión sin mensajes y errores sanitizados. En la instalación personal ya está activo; el usuario confirmó la recepción real del correo y el cambio de contraseña. En una instalación nueva se configura la cuenta y su contraseña de aplicación. Resend conserva su adaptador HTTPS con idempotencia como alternativa opcional.
- Acceso con Google: botón oficial, registro de alumnos, vinculación con contraseña actual, nonce de un solo uso y sesiones propias. El usuario confirmó la vinculación de su cuenta existente y el inicio de sesión real con Google en local. En instalaciones nuevas se configura GOOGLE_CLIENT_ID.
- Implementados Mis cursos, módulos y lecciones con borradores, publicación, archivado, vistas previas y avance del alumno. El acceso depende de inscripciones y pagos válidos; los reembolsos conservan el historial y retiran el acceso correspondiente.
- Suite local verificada contra MySQL 8.0.46: 90 pruebas unitarias/HTTP y 108 de integración, incluidas 54 de pagos. En la verificación remota anterior pasaron 90 de integración en Aiven y 88 unitarias/HTTP en Node.js 24 de Alwaysdata; no se repitieron durante el trabajo local. También se completaron anteriormente un pago de prueba con 3D Secure y la devolución total de $1.00 MXN con el proveedor sandbox real. Consulta [los resultados](docs/VERIFICACION.md).
- Semillas y panel personal verificados: un superadministrador activo y tres cursos publicados. En una instalación nueva, completa `BOOTSTRAP_ADMIN_EMAIL` y `BOOTSTRAP_ADMIN_PASSWORD` en `apps/api/.env` y ejecuta `npm run db:seed`. Las pruebas usan cuentas temporales independientes.

## Git y despliegue

El repositorio privado está en [DevAMZ/english-in-five-minutes](https://github.com/DevAMZ/english-in-five-minutes), con `main` como rama de publicación. Las ramas usan `feature/`, `fix/` o `docs/`, según el trabajo. No subas `.env`, archivos de `.local` ni credenciales.

El frontend está publicado en [English in Five Minutes](https://english-in-five-minutes.netlify.app/). Netlify sirve React y reenvía `/api` mediante un proxy firmado a Moleculer en Alwaysdata, conectado por TLS a MySQL en Aiven. Los secretos del servidor permanecen en Alwaysdata; Netlify conserva únicamente el secreto privado de su proxy. `APP_URL` y `WEB_ORIGIN` apuntan al frontend final.

Consulta [la arquitectura](docs/ARQUITECTURA.md) y [las etapas pendientes](docs/ROADMAP.md).

El portafolio usa Netlify Free para React, Alwaysdata Free para Moleculer y Aiven MySQL Free para los procedimientos, conservando Gmail. Consulta [compatibilidad y límites](docs/ALOJAMIENTO_GRATUITO.md). Alwaysdata Free solo admite uso personal sin ventas reales; la aplicación se mantiene en sandbox durante las demostraciones.

Los planes gratuitos de Aiven y Alwaysdata ya fueron confirmados por el usuario. MySQL 8.4.11 de Aiven está conectado con TLS, 20 migraciones aplicadas, usuario de aplicación limitado a `EXECUTE`, superadministrador y tres cursos publicados. Las 90 pruebas de integración también pasaron en Aiven. Consulta [la configuración separada y la verificación](docs/CONFIGURACION_AIVEN.md).

El API está publicado en Alwaysdata, con MySQL y autenticación de Gmail comprobados desde el alojamiento. Pasaron las 88 pruebas unitarias/HTTP en Node.js 24. A través del dominio final de Netlify se verificaron salud, catálogo, login, cookie segura, dashboard, logout, rechazo de la sesión revocada y de un origen ajeno. Consulta [el estado de Alwaysdata](docs/DESPLIEGUE_ALWAYSDATA.md).

El navegador muestra el catálogo y el botón oficial de Google. El usuario autorizó el origen final en Google Cloud y confirmó el inicio de sesión y la vinculación desde el sitio publicado. Los pagos sandbox y el webhook también están verificados en ese entorno. Consulta [la configuración de Netlify](docs/DESPLIEGUE_NETLIFY.md) y [la verificación publicada de pagos](docs/VERIFICACION_OPENPAY_PUBLICADO.md).

Para administrar clases y apartados, consulta [Horarios, cupos y reservas](docs/HORARIOS_RESERVAS.md).

Para gestionar módulos, publicar lecciones y consultar el avance del alumno, consulta [Mis cursos y progreso](docs/MIS_CURSOS_PROGRESO.md).

Los tres cursos ya incluyen seis lecciones de demostración cada uno, cargadas en local y Aiven. La carga opcional se puede repetir con `npm run db:seed:learning` o `npm run db:seed:learning:aiven`; conserva los elementos existentes. Consulta los detalles y las condiciones de repetición en la misma guía.

Para probar inscripciones y pagos, consulta [Openpay personalizado en sandbox](docs/OPENPAY_SANDBOX.md).

El checkout mantiene activos tarjeta, referencias Paynet y SPEI. Alipay está desactivado temporalmente mientras se comprueba su sandbox. Incluye logos oficiales, MSI configurables y puntos cuando el proveedor confirma su disponibilidad. Consulta [métodos, reglas y pruebas de Openpay](docs/METODOS_PAGO_OPENPAY.md). En esta cuenta se verificaron 3, 6, 9 y 12 meses; 18 permanece soportado en código, pendiente de aceptación por el proveedor para la tarjeta probada.

El recorrido publicado de reserva, checkout, 3D Secure, confirmación y comprobante ya se verificó con Openpay sandbox real. El webhook está registrado y verificado, y sus repeticiones no duplicaron la confirmación. Consulta [los resultados y el cierre de los datos de prueba](docs/VERIFICACION_OPENPAY_PUBLICADO.md).

Para cerrar revisiones, consulta [Resoluciones y reembolsos](docs/RESOLUCIONES_PAGOS.md).

Para configurar el correo sin comprar dominio, consulta [Gmail y Netlify](docs/CORREO_GMAIL.md). [Resend y dominios](docs/CORREO_RESEND.md) queda como alternativa opcional.

Para habilitar el botón y vincular tu cuenta existente, consulta [Iniciar sesión con Google](docs/LOGIN_GOOGLE.md).

Para revisar la corrección de las dependencias de Moleculer y sus comprobaciones, consulta [Seguridad de dependencias](docs/SEGURIDAD_DEPENDENCIAS.md).
