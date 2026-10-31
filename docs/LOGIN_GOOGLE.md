# Iniciar sesión con Google

La plataforma incorpora Google Identity Services con el botón oficial en login y registro, y vinculación desde Mi cuenta. El usuario conserva su cuenta local, permisos, cursos, pagos y reservas. El acceso con correo y contraseña continúa disponible. Esta integración de identidad es independiente del Gmail usado para enviar recuperaciones.

## Configuración local

En Google Cloud Console, crea o selecciona el proyecto **English in Five Minutes**. En Google Auth Platform configura el nombre visible, el correo de soporte y la audiencia externa. Para esta integración basta con identidad, correo y perfil básico (`openid`, `email`, `profile`).

En Clientes, crea un cliente OAuth de tipo **Aplicación web**. Autoriza estos orígenes de JavaScript:

```text
http://127.0.0.1:5173
http://localhost:5173
http://localhost
```

Usa `http://127.0.0.1:5173` para probar la aplicación: es el origen configurado actualmente en el backend. Los otros orígenes se pueden autorizar en Google para desarrollo, pero no sustituyen WEB_ORIGIN ni la configuración de cookies/CORS del proyecto.

El flujo utiliza ventana emergente con callback de JavaScript; no requiere una URL de redirección en ese cliente. No necesitas un secreto del cliente ni una cuenta de servicio.

Copia únicamente el ID público del cliente a `C:\Users\alexb\Documents\MyPersonalProject\apps\api\.env`:

```dotenv
GOOGLE_CLIENT_ID=1234567890-identificador.apps.googleusercontent.com
```

El ejemplo no es un cliente real. No pegues contraseñas, claves SMTP o secretos OAuth en este campo ni en el chat.

El backend publica este identificador público en `/api/auth/google/config`, y React utiliza ese valor. Por eso no es necesario duplicarlo en un `.env` del frontend y se evita configurar dos audiencias diferentes por error. El ID no es una credencial privada; el resto del `.env` sí contiene secretos y permanece excluido de Git.

Ese endpoint devuelve exclusivamente `enabled` y `clientId`. No devuelve el archivo `.env`, secretos de Google, llaves privadas, contraseñas SMTP ni credenciales de MySQL. OAuth define el identificador de cliente como público y prohíbe utilizarlo por sí solo como autenticación. Ocultarlo en el JavaScript o cambiarlo de endpoint no lo convierte en secreto: el navegador debe enviarlo a Google. Se comprueba la credencial firmada, el nonce y la cookie del navegador antes de crear una sesión. Referencia: [OAuth 2.0, sección 2.2](https://www.rfc-editor.org/rfc/rfc6749#section-2.2).

Desde la raíz del proyecto:

```powershell
npm run db:setup
npm run google:check
npm run dev
```

Si `npm run dev` ya está ejecutándose, detén esa ejecución con Ctrl+C antes de iniciarla de nuevo. El API debe reiniciarse al cambiar `.env`. `google:check` revisa el formato y muestra el origen esperado; no autentica con Google ni demuestra que el cliente esté autorizado.

Sin GOOGLE_CLIENT_ID, o si su formato es incorrecto, React no muestra el botón y el login habitual sigue funcionando. Las acciones de Google devuelven un error controlado. En la instalación personal ya se guardó el ID proporcionado por el usuario, se reinició el API y se comprobó que el botón oficial carga sin errores en la consola del navegador. Posteriormente, el usuario confirmó que vinculó su cuenta existente y pudo iniciar sesión con Google. Las pruebas automatizadas no usan cuentas personales ni credenciales de Google reales; la confirmación del usuario corresponde al recorrido manual en local.

## Reglas aprobadas

- Una identidad nueva crea únicamente un alumno, con contraseña local nula. No se genera una contraseña ficticia.
- Si el correo ya pertenece a una cuenta existente sin esa identidad vinculada, el acceso pide iniciar sesión con su contraseña y vincular Google desde Mi cuenta. No fusiona automáticamente las cuentas.
- La vinculación requiere la sesión vigente y confirmar la contraseña **actual**. No se utiliza BOOTSTRAP_ADMIN_PASSWORD para reautenticar una cuenta que ya cambió su contraseña.
- Para vincular se selecciona la cuenta de Google con el mismo correo del perfil. Cada usuario admite una identidad de Google, y una identidad no puede pertenecer a dos usuarios. No hay desvinculación en esta etapa.
- Una cuenta desactivada no puede entrar por ninguno de los dos métodos. Los roles se toman de MySQL; Google no asigna permisos administrativos.
- Si Google no proporciona nombre y apellidos válidos, se solicitan antes de crear el usuario. El formulario usa las validaciones de nombres existentes, incluidos acentos y apóstrofos.
- Una cuenta creada con Google puede establecer una contraseña utilizando el flujo de recuperación por correo. Esto revoca sus sesiones anteriores y conserva la identidad de Google vinculada.
- Una identidad ya vinculada se identifica por `sub`. Un cambio del correo en Google no reasigna la cuenta ni sobrescribe el correo del perfil local.

## Seguridad y persistencia

`google-auth-library` verifica firma, audiencia, emisor y vigencia. El backend exige `email_verified=true`, un `sub` de texto válido y el nonce del intento. Los errores originales de la librería no llegan a la respuesta pública ni a los logs propios porque pueden contener el JWT completo. Las claves públicas se obtienen por el endpoint oficial de la librería y se reutiliza su caché; las solicitudes de certificados tienen tiempo acotado y no hacen reintentos automáticos.

El servidor genera un desafío de cinco minutos. Guarda únicamente hashes del nonce y de una cookie HttpOnly que liga el intento al navegador. El propósito distingue acceso de vinculación; esta última también queda ligada al usuario, a la sesión y al hash de contraseña confirmado. El gateway exige el origen permitido en los POST. No se aceptan correos, roles ni identificadores de usuario enviados por React como prueba de identidad.

La credencial de Google permanece solo en memoria mientras se completa un nombre faltante. El desafío todavía no está consumido durante ese formulario. Se consume una sola vez cuando la transacción termina con un acceso o una vinculación correctos. Expira a los cinco minutos aunque el ID token dure más. Una página abierta durante más tiempo debe preparar otro intento. Al recargar login o cambiar a registro se recupera el mismo desafío de acceso si sigue vigente y sin consumir; no se renueva su fecha ni la cookie. Para ese acceso el nonce se deriva de la cookie HttpOnly aleatoria mediante SHA-256 con un prefijo específico, y en MySQL siguen guardándose solo hashes. La vinculación siempre requiere una confirmación nueva de contraseña; no se reutiliza mediante este mecanismo.

Las sesiones propias conservan ocho horas de vigencia y cookies HttpOnly. No se guardan tokens de Google en localStorage ni se mantienen refresh tokens. Las tres operaciones POST de Google —preparar el desafío, iniciar sesión y vincular— comparten un presupuesto técnico de **60 solicitudes por IP en una ventana de 60 segundos**. Se cuenta cada petición, incluida la recuperación de un desafío vigente. La solicitud 61 se rechaza con un mensaje que indica los segundos restantes y la cabecera Retry-After. Consultar configuración y estado mediante GET no consume ese presupuesto.

Se retiraron los tres límites de cinco solicitudes por quince minutos de Google; los registros anteriores ya no participan, aunque permanezcan en la tabla. Los accesos correctos y las preparaciones con contraseña correcta no generan un bloqueo de quince minutos. La confirmación de contraseña conserva los controles existentes de cinco fallos por cuenta o IP en quince minutos; no se borran los fallos al cambiar esta política. Las validaciones de credencial, nonce, sesión, actividad, correo y permisos siguen siendo obligatorias.

El procedimiento sp_google_request_limit incrementa y consulta el contador dentro de una transacción, para admitir exactamente las primeras 60 solicitudes incluso con concurrencia. La ventana se inicia con la primera petición y se renueva al transcurrir 60 segundos; el contador se satura en 61 para evitar desbordamientos. Los distintos orígenes de IP tienen contadores independientes. Detrás de un proxy, antes de desplegar, debe configurarse de forma segura cómo identificar la IP real: no se confía automáticamente en cabeceras aportadas por cualquier cliente.

React comparte una petición de preparación mientras está en curso y permite recibir su cookie aunque se desmonte el componente, evitando peticiones duplicadas o desafíos sin cookie por navegación. La recuperación del desafío no renueva su vencimiento de cinco minutos.

Migraciones nuevas:

- `012_google_schema.sql`: identidad de Google, desafíos y contraseña nullable para cuentas que nacen con Google. Identificadores internos INT; `sub` VARCHAR con comparación binaria.
- `013_google_procedures.sql`: emisión/consulta de desafíos, estado de cuenta, acceso, vinculación y estado del método de acceso.
- `014_google_challenge_lock_order.sql`: completa la limpieza acotada antes de bloquear usuarios para conservar un orden de bloqueos consistente.
- `015_google_challenge_remaining_time.sql`: devuelve la vigencia restante del desafío para recuperarlo sin extender su vencimiento.
- `016_google_request_limit.sql`: contador transaccional compartido de 60 POST de Google por IP y minuto, con tiempo de espera restante.

Todas las operaciones de la aplicación se realizan mediante procedimientos parametrizados y la cuenta de ejecución conserva permiso EXECUTE. La creación de usuario, la identidad, la sesión y el consumo del desafío se confirman en una transacción. Un bloqueo por identidad y las claves únicas impiden duplicar cuentas en accesos simultáneos. La limpieza de desafíos elimina como máximo 100 registros vencidos por emisión.

## Probar una cuenta existente

1. Inicia sesión con el correo y la contraseña que usas actualmente.
2. Abre Mi cuenta → Acceso con Google.
3. Escribe la contraseña actual y prepara la vinculación.
4. Pulsa el botón oficial y selecciona el mismo correo en Google.
5. Comprueba la confirmación, cierra sesión y entra mediante Google.
6. Verifica que se conservan perfil, permisos, cursos y reservas.

Para probar un registro nuevo, usa otra cuenta de Google cuyo correo no exista en el proyecto. Si faltan nombres válidos, completa el formulario y confirma que accede como alumno. También puedes probar la recuperación para establecer una contraseña local.

## Netlify y publicación

Al conocer la URL pública, añade su origen HTTPS exacto al cliente de Google, sin rutas ni comodines. Configura APP_URL y WEB_ORIGIN en el backend, comprueba cookies y CORS y reinicia el API. La dirección de Netlify sirve como origen del sitio; no se compra un dominio para probar el botón localmente. Los requisitos de marca, página de privacidad y eventual verificación pública de Google se revisarán con la URL definitiva y el estado del proyecto en su consola.

No se solicitan permisos sensibles de otros servicios de Google. La configuración de audiencia y el acceso público se deben revisar antes del despliegue. El inicio de sesión básico tiene una excepción a las restricciones generales de usuarios de prueba cuando solo solicita perfil, correo y OpenID; no se debe asumir esa excepción si se agregan otros permisos.

Fuentes: [configuración de Google Identity Services](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid), [verificación en el servidor](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token), [botón, nonce y FedCM](https://developers.google.com/identity/gsi/web/reference/js-reference), [orígenes locales permitidos](https://developers.google.com/identity/protocols/oauth2/javascript-implicit-flow#origin-validation) y [audiencia y pruebas](https://support.google.com/cloud/answer/15549945?hl=en).
