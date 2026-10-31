# Correos con Resend

**Alternativa opcional.** La opción elegida para el portafolio sin comprar dominio es [Gmail por SMTP](CORREO_GMAIL.md). Esta guía conserva las instrucciones para usar Resend si más adelante decides verificar un dominio propio.

La recuperación de contraseña puede enviar sus mensajes mediante la API HTTPS de Resend. Se conserva la plantilla en español, su versión de texto, los acentos, el enlace con token de un solo uso, su vigencia de 20 minutos y la revocación de sesiones al cambiar la contraseña. Los datos de recuperación siguen pasando por los procedimientos almacenados existentes; esta integración no requiere migraciones SQL.

## 1. Elegir cómo empezar

Puedes probar sin comprar un dominio usando `onboarding@resend.dev` como remitente. Resend restringe ese remitente a la dirección con la que registraste tu cuenta; todavía no sirve para entregar recuperaciones a todos los alumnos. Para enviar a otros destinatarios necesitas un dominio propio verificado.

El plan gratuito consultado ofrece 3,000 correos al mes y un máximo de 100 al día. El dominio se registra por separado y normalmente tiene renovación anual. La integración no activa planes pagados ni compras de dominios.

## 2. Dominio propio, cuando decidas registrarlo

1. Elige un nombre disponible y regístralo con un proveedor de dominios, en una cuenta que controles.
2. Conserva acceso al panel DNS del dominio.
3. En Resend → Domains → Add Domain, añade el dominio o un subdominio dedicado, como `correo.tudominio.com`.
4. Copia en el panel DNS los registros de verificación, SPF y DKIM que Resend muestre para ese dominio. Usa los valores exactos de tu cuenta; no copies registros de otro proyecto. Verifica también tu política DMARC.
5. Cuando Resend marque el dominio como verificado, elige un remitente como `hola@correo.tudominio.com`.

Mantén desactivado el seguimiento de aperturas y enlaces para los mensajes de recuperación de contraseña.

No necesitas tener el sitio publicado ni contratar SMTP para verificar el remitente. Los enlaces de recuperación seguirán utilizando APP_URL; en desarrollo apuntan al sitio local. Cuando publiques la aplicación, configura su URL HTTPS real. Resend no crea automáticamente un buzón para recibir respuestas: eso se configura aparte si lo necesitas.

## 3. Generar una clave exclusiva del proyecto

En [Resend → API Keys](https://resend.com/api-keys):

1. Selecciona Create API key.
2. Ponle un nombre como `English in Five Minutes - desarrollo`.
3. Elige **Sending access**. Para tu dominio propio, restringe la clave a ese dominio verificado. Para el remitente de prueba, usa una clave de envío que permita ese entorno; el panel puede mostrar All Domains mientras no has añadido el dominio personal.
4. Copia la clave únicamente a `RESEND_API_KEY` en `apps/api/.env`. No la pongas en el frontend ni en variables VITE; no la compartas por el chat ni la subas a Git.

## 4. Activar la integración

Para pruebas con tu propio correo:

```dotenv
MAIL_TRANSPORT=resend
MAIL_FROM="English in Five Minutes <onboarding@resend.dev>"
RESEND_API_KEY=PEGA_AQUI_TU_CLAVE_DE_ENVIO
```

Cuando tengas tu dominio verificado, cambia únicamente el remitente y, si hace falta, usa la clave restringida a ese dominio:

```dotenv
MAIL_TRANSPORT=resend
MAIL_FROM="English in Five Minutes <hola@correo.tudominio.com>"
RESEND_API_KEY=PEGA_AQUI_TU_CLAVE_DE_ENVIO
```

Los valores de ejemplo no son claves válidas. Para cambiar desde Gmail a Resend, configura las tres variables juntas y reinicia el API. No es necesario borrar las credenciales SMTP: el transporte seleccionado determina qué proveedor se utiliza. El API no sustituye un fallo de Resend por un archivo local silenciosamente.

Reinicia el API después de guardar `.env`, y ejecuta desde la raíz:

```powershell
npm run mail:check
npm run dev
```

`mail:check` comprueba solo la configuración local, sin mostrar la clave ni enviar correos. Una clave con formato correcto todavía puede estar revocada o no tener el permiso necesario: la autorización real se confirma al enviar.

Para comprobar el recorrido completo, abre `http://127.0.0.1:5173/recuperar-contrasena` y solicita recuperar una cuenta registrada con un correo al que puedas entregar en el modo elegido. Revisa la bandeja y la carpeta de spam. En Resend → Emails puedes revisar si el proveedor aceptó el mensaje y sus eventos de entrega.

## Errores y protección de datos

- Se usa únicamente `https://api.resend.com/emails`, con Bearer privado en el servidor.
- Cada mensaje lleva una referencia de idempotencia calculada con el hash del token. El token completo no aparece en esa referencia ni se registra en los logs.
- Los reintentos por fallos transitorios reutilizan exactamente el cuerpo y la referencia del mismo mensaje. Un nuevo pedido de recuperación genera un enlace nuevo e invalida el anterior, como ya ocurría.
- Hay como máximo tres intentos de seis segundos, con esperas cortas. Un Retry-After largo se reporta sin bloquear el API durante minutos u horas.
- Los errores permanentes, las credenciales rechazadas y las cuotas diarias/mensuales no se reintentan automáticamente. No se cambia el plan de Resend al alcanzar una cuota.
- La respuesta pública de recuperación continúa siendo genérica para evitar revelar si el correo está registrado. Los errores del proveedor no exponen claves, destinatarios ni enlaces de recuperación.
- Una respuesta aceptada por Resend no demuestra por sí sola que el mensaje llegó a la bandeja. Los eventos de entrega se revisan en su dashboard; no se añadió un webhook ni una cola durable de correos en esta etapa.
- En producción, Resend exige HTTPS para APP_URL y un remitente de tu dominio verificado; `file` y el remitente de prueba `resend.dev` están bloqueados. Esta condición de dominio corresponde a Resend; Gmail utiliza la cuenta autenticada.

`MAIL_TRANSPORT=file` queda disponible para las pruebas automatizadas sin envíos externos. `smtp` conserva compatibilidad opcional, pero no es necesario para usar Resend. El comando `mail:inbox` indica qué transporte está seleccionado para evitar confundir correos históricos con mensajes nuevos.

Fuentes: [introducción de Resend](https://resend.com/docs/introduction), [API de envío](https://resend.com/docs/api-reference/emails/send-email), [dominios](https://resend.com/docs/dashboard/domains/introduction), [restricción del remitente de prueba](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain), [idempotencia](https://resend.com/docs/dashboard/emails/idempotency-keys) y [límites del plan](https://resend.com/pricing).
