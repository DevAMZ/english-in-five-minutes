# Preparar MySQL y el correo en Windows

## 1. Comprobar el servidor

Abre tu conexión en MySQL Workbench y ejecuta:

```sql
SELECT VERSION() AS version_servidor, @@hostname AS servidor, @@port AS puerto;
SELECT CURRENT_USER() AS usuario;
```

Necesitamos la versión de **MySQL Server**, no la versión de Workbench. El proyecto usa funciones de MySQL 8.0.16 o posterior.

Si Workbench no puede conectarse a `127.0.0.1:3306`, abre `services.msc` y busca el servicio de MySQL; suele llamarse `MySQL80` o `MySQL84`. Inícialo si existe. El nombre puede variar según la instalación.

Si solo tienes Workbench, instala también MySQL Community Server desde [el sitio oficial](https://dev.mysql.com/downloads/mysql/). Configura el puerto 3306 y conserva la contraseña de la cuenta administrativa. No cambies ni elimines bases existentes.

## 2. Completar el archivo privado

Abre `apps/api/.env` con tu editor. El archivo ya se crea al ejecutar `npm run setup`.

```dotenv
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=english_in_five_minutes
DB_ADMIN_USER=root
DB_ADMIN_PASSWORD="TU_CONTRASEÑA_LOCAL"
DB_USER=eifm_app
DB_PASSWORD=CONSERVA_LA_CONTRASEÑA_GENERADA_POR_SETUP
DB_ACCOUNT_HOST=localhost

BOOTSTRAP_ADMIN_NAME=TuNombre
BOOTSTRAP_ADMIN_LAST_NAME=TusApellidos
BOOTSTRAP_ADMIN_EMAIL=tu.correo@example.com
BOOTSTRAP_ADMIN_PASSWORD="Una contraseña propia de al menos 12 caracteres"
```

Los valores anteriores son ejemplos, no credenciales que funcionen. Si tu usuario administrativo no es `root`, utiliza el que aparece en tu conexión de Workbench. Pon entre comillas los valores con espacios o `#`. No publiques este archivo ni envíes las contraseñas por el chat.

`DB_ADMIN_*` se utiliza solo en los comandos de instalación y pruebas. El API usa exclusivamente `DB_USER` y `DB_PASSWORD`. La aplicación no debe conectarse como `root`.

Desde la raíz del proyecto:

```powershell
npm run db:setup
npm run db:check
npm run db:seed
npm run test:integration
npm run dev
```

Si la cuenta `eifm_app` ya existía con otra contraseña, `db:setup` no cambia su contraseña automáticamente. Configura una cuenta nueva y exclusiva o ajusta sus credenciales conscientemente desde Workbench.

Las migraciones ya aplicadas no se editan: se añade una migración nueva para el siguiente cambio. Si una migración falla antes de registrarse, revisa el error y los objetos parcialmente creados antes de volver a aplicarla; MySQL no revierte todo el DDL mediante una transacción.

## 3. Correo con Gmail

Para este portafolio se utiliza una cuenta Gmail y una contraseña de aplicación de Google, sin comprar dominio:

```dotenv
MAIL_TRANSPORT=smtp
MAIL_FROM=
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=tu.cuenta@gmail.com
SMTP_PASSWORD="PEGA_AQUI_LA_CONTRASEÑA_DE_APLICACION"
```

Activa la verificación en dos pasos y genera una [contraseña de aplicación](https://myaccount.google.com/apppasswords); no uses la contraseña habitual de la cuenta. El remitente se calcula a partir de SMTP_USER si MAIL_FROM está vacío. Consulta [la guía completa de Gmail](CORREO_GMAIL.md), ejecuta `npm run mail:check` y `npm run mail:verify`, y reinicia el API después de guardar `.env`. El segundo comando verifica conexión y autenticación sin enviar mensajes. Resend permanece como [alternativa opcional](CORREO_RESEND.md).

### Buzón local solo para pruebas sin envíos externos

Para las pruebas automatizadas o una revisión sin conexión, selecciona `MAIL_TRANSPORT=file`. Para comprobar la recuperación en ese modo:

1. Crea una cuenta o prepara el superadministrador.
2. Abre `http://127.0.0.1:5173/recuperar-contrasena` e introduce su correo.
3. Ejecuta `npm run mail:inbox` en otra terminal.
4. Abre el enlace mostrado y establece la nueva contraseña.
5. Comprueba que puedes iniciar sesión y que el enlace usado ya no funciona.

Los mensajes están en `.local/mail/*.eml`. Puedes abrirlos con un cliente de correo. Contienen enlaces privados de recuperación y están excluidos de Git.

## 4. SMTP local opcional con Mailpit

Si prefieres una bandeja web, descarga Mailpit para Windows desde [sus publicaciones oficiales](https://github.com/axllent/mailpit/releases). Es una herramienta local de pruebas, no un servicio de entrega a destinatarios reales.

Arráncalo vinculado a la interfaz local:

```powershell
.\mailpit.exe --listen 127.0.0.1:8025 --smtp 127.0.0.1:1025
```

Configura el API:

```dotenv
MAIL_TRANSPORT=smtp
MAIL_FROM="English in Five Minutes <hola@english.local>"
SMTP_HOST=127.0.0.1
SMTP_PORT=1025
SMTP_SECURE=false
SMTP_USER=
SMTP_PASSWORD=
```

Reinicia el API después de cambiar `.env`. Visita `http://127.0.0.1:8025` para revisar los mensajes.

## 5. Correo para producción

Para el portafolio con pocos envíos puede mantenerse Gmail. El backend debe estar en un alojamiento que permita SMTP saliente. Netlify puede alojar React en su dirección gratuita; APP_URL y WEB_ORIGIN deben coincidir con la URL pública HTTPS. Las credenciales SMTP se guardan exclusivamente en el backend.

Gmail tiene cuotas y posibles bloqueos de seguridad: no se ofrece como solución para envíos de gran volumen. No se deshabilita la validación de certificados TLS. `MAIL_TRANSPORT=file` y el remitente de prueba de Resend están bloqueados en producción. Si más adelante eliges Resend, entonces se configurará su dominio verificado y la clave correspondiente.

## 6. Acceso con Google opcional

Completa `GOOGLE_CLIENT_ID` en `apps/api/.env` con el ID público de un cliente OAuth de tipo Aplicación web y autoriza el origen exacto del frontend en Google. Ejecuta `npm run google:check` y reinicia el API. React consulta ese identificador público al backend; no se configura un secreto del cliente ni se duplica el ID en el frontend.

Sin el ID, el login habitual permanece disponible. Las cuentas existentes se vinculan desde Mi cuenta después de confirmar la contraseña actual. Consulta [la configuración y las reglas completas](LOGIN_GOOGLE.md).

## Errores habituales

Para habilitar los pagos de prueba, sigue [Openpay personalizado en sandbox](OPENPAY_SANDBOX.md). Reinicia el API cuando cambies las llaves en `.env`; ejecutar las semillas no cambia la contraseña de una cuenta existente.

| Mensaje                    | Revisar                                                                                 |
| -------------------------- | --------------------------------------------------------------------------------------- |
| MySQL no responde          | Servidor iniciado, host y puerto                                                        |
| Credenciales rechazadas    | Cuenta y contraseña correctas en `.env`                                                 |
| No existe el procedimiento | Ejecutar `npm run db:setup`                                                             |
| No hay cursos publicados   | Ejecutar `npm run db:seed` o publicar un curso                                          |
| Origen no permitido        | Abrir `127.0.0.1:5173` y hacer coincidir `WEB_ORIGIN`                                   |
| Correo no recibido         | En modo `file`, revisar `npm run mail:inbox`; en SMTP, comprobar Mailpit o el proveedor |
