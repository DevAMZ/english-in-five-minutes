# Correo con Gmail, sin comprar dominio

El portafolio puede usar la dirección gratuita de Netlify y enviar recuperaciones desde una cuenta Gmail del proyecto a otros destinatarios. El remitente será **English in Five Minutes <tu.cuenta@gmail.com>**. El sitio y el correo pueden tener direcciones diferentes. No se necesita Resend ni verificar un dominio propio para esta opción.

La integración conserva la plantilla en español, HTML y texto, los acentos, el token de un solo uso, sus 20 minutos de vigencia y la revocación de sesiones. Los datos de recuperación siguen pasando por los procedimientos almacenados existentes. No requiere migraciones ni dependencias nuevas.

## 1. Preparar la cuenta de Google

1. Usa una cuenta Gmail que controles, preferiblemente dedicada al proyecto.
2. En [Seguridad de Google](https://myaccount.google.com/security), activa la **verificación en dos pasos**.
3. Abre [Contraseñas de aplicación](https://myaccount.google.com/apppasswords).
4. Crea una contraseña de aplicación llamada **English in Five Minutes**.
5. Guarda la contraseña generada únicamente en el `.env` del backend. No uses la contraseña habitual de Google, no la compartas por el chat y no la subas a Git.

Si Google no muestra la opción, consulta [sus requisitos](https://support.google.com/accounts/answer/185833?hl=es): algunas cuentas de organización, Protección Avanzada o configuraciones solo con llaves de seguridad no permiten contraseñas de aplicación. No desactives la seguridad de la cuenta para intentar habilitarla. OAuth es otra posibilidad, pero no está implementado en este transporte.

## 2. Configurar el backend

En `C:\Users\alexb\Documents\MyPersonalProject\apps\api\.env`:

```dotenv
MAIL_TRANSPORT=smtp
MAIL_FROM=
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=tu.cuenta@gmail.com
SMTP_PASSWORD="PEGA_AQUI_LA_CONTRASEÑA_DE_APLICACION"
```

El ejemplo es una plantilla: reemplaza el correo y la contraseña por tus valores reales. El sistema elimina los espacios de agrupación de la contraseña únicamente cuando el host es Gmail. Con `MAIL_FROM` vacío se calcula el nombre visible y la dirección a partir de `SMTP_USER`. Si especificas `MAIL_FROM`, utiliza la misma dirección autenticada; no inventes una dirección con el nombre de Netlify.

Como alternativa, Gmail acepta el puerto 587 con `SMTP_SECURE=false`: se exige STARTTLS antes de autenticar. No se deshabilita la validación de certificados.

Mientras preparas las credenciales puedes conservar `MAIL_TRANSPORT=file`. Para activar los envíos, cambia a `smtp` y reinicia el API. En la instalación personal ya se comprobó la autenticación con Gmail y se activó SMTP; el usuario confirmó que recibió el correo real y cambió la contraseña desde el enlace. No se cambia de transporte automáticamente si Gmail falla.

## 3. Comprobar sin enviar mensajes

Desde la raíz del proyecto:

```powershell
npm run mail:check
npm run mail:verify
```

`mail:check` comprueba la configuración local. `mail:verify` conecta al servidor y verifica la autenticación; no manda correos ni genera enlaces de recuperación. Un resultado correcto no garantiza la entrega posterior a un destinatario concreto. Ambos comandos evitan mostrar contraseñas y respuestas privadas de SMTP.

Reinicia el backend después de modificar `.env`:

```powershell
npm run dev
```

Si ya tienes el frontend y el API iniciados, detén esa ejecución con Ctrl+C antes de volver a arrancarlos, para no duplicar procesos.

## 4. Probar la recuperación

1. Usa una cuenta registrada en la aplicación cuyo correo controles.
2. Abre `http://127.0.0.1:5173/recuperar-contrasena` y solicita el enlace.
3. Revisa la bandeja del destinatario y la carpeta de spam.
4. Abre el enlace dentro de sus 20 minutos, cambia la contraseña e inicia sesión con ella.
5. El enlace consumido ya no funciona y las sesiones anteriores quedan revocadas.

La respuesta pública sigue siendo genérica para evitar revelar si una cuenta existe. Las pruebas automatizadas utilizan un servidor SMTP simulado en loopback y MySQL temporal; nunca envían a Gmail ni a personas reales.

## 5. Publicar en Netlify

- El frontend puede utilizar `https://nombre-disponible.netlify.app`, sin comprar dominio.
- Moleculer y MySQL necesitan alojamiento aparte. El alojamiento del API debe permitir conexiones SMTP salientes; compruébalo con `mail:verify` desde ese servidor. Si bloquea SMTP, esta configuración no basta y habrá que elegir otro alojamiento o integrar una alternativa por HTTPS.
- En el **backend** configura `APP_URL` y `WEB_ORIGIN` con la URL HTTPS real del frontend, sin barra al final. Así los enlaces del correo apuntarán al sitio publicado, no a `127.0.0.1`.
- Guarda `SMTP_USER` y `SMTP_PASSWORD` como secretos del backend. No los pongas en variables `VITE_*` ni en el frontend de Netlify.
- Antes de publicar, comprueba también la configuración del API, cookies, CORS y la recuperación desde otro dispositivo. Esta integración de correo no significa que el despliegue completo ya esté realizado.

## Límites y errores

Gmail es una opción para el portafolio y pocos envíos. Tiene cuotas y puede bloquear accesos de servidores por motivos de seguridad; no ofrece garantías de entrega para un servicio con muchos alumnos. No existe una cola durable ni un sistema de eventos de entrega en esta etapa. Resend conserva su integración como alternativa opcional cuando tengas un dominio verificado.

| Problema                                                 | Qué revisar                                                                   |
| -------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Credenciales rechazadas                                  | Correo completo, verificación en dos pasos y contraseña de aplicación vigente |
| Conexión no confirmada                                   | Red, puerto y permiso de SMTP saliente del alojamiento                        |
| Gmail deja de enviar tras cambiar la contraseña habitual | Google revoca las contraseñas de aplicación al cambiarla; genera otra         |
| El enlace abre el sitio local                            | Cambia APP_URL en el backend al publicar                                      |
| Correo aceptado, pero no aparece                         | Spam, dirección del destinatario, actividad de seguridad y límites de Google  |
| `mail:inbox` muestra mensajes antiguos                   | Solo `file` genera archivos `.eml`; SMTP entrega mediante el proveedor        |

Se mantienen los límites de recuperación ya existentes. Los errores SMTP se sanitizan; no incluyen contraseña, token ni destinatario en los logs propios. No se reintenta un envío SMTP automáticamente tras un timeout: el servidor podría haberlo aceptado y SMTP no ofrece la idempotencia de la API de Resend. Una aceptación SMTP tampoco demuestra que el mensaje llegó a la bandeja.

Fuentes: [Gmail con Nodemailer](https://nodemailer.com/guides/using-gmail), [transporte SMTP](https://nodemailer.com/smtp), [contraseñas de aplicación de Google](https://support.google.com/accounts/answer/185833?hl=es), [límites de Gmail](https://support.google.com/mail/answer/22839?hl=es) y [direcciones de Netlify](https://docs.netlify.com/manage/domains/domains-fundamentals/understand-domains/).
