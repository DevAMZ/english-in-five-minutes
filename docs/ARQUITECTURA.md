# Arquitectura

Una aplicación React para el sitio público, el alumno y el backoffice. Un backend Moleculer con servicios en un mismo proceso durante la primera etapa. Persistencia en MySQL y SQL versionado en el repositorio.

```text
React JSX → /api → Gateway Moleculer → Servicios → Repositorios
                                                    ↓
                                         CALL procedimiento(?, ?)
                                                    ↓
                                                  MySQL
```

## Límites y permisos

- El gateway publica aliases explícitos; no expone acciones del broker, del correo ni de la base de datos.
- Cada operación privada comprueba permisos en el backend. Los procedimientos administrativos vuelven a verificar el actor.
- Los repositorios admiten únicamente procedimientos conocidos y cantidades de parámetros predefinidas.
- La cuenta de ejecución recibe `EXECUTE`, sin permisos de lectura o escritura directa sobre las tablas. La cuenta administrativa se usa para migraciones y pruebas.
- Los procedimientos no construyen SQL dinámico con entradas del usuario. Las búsquedas tratan las entradas como texto; las páginas son enteros acotados.
- La lista de superadministradores se protege con un bloqueo dentro de la transacción para evitar bajas concurrentes del último administrador.

## Autenticación

- bcrypt asíncrono, coste 12, contraseñas sin truncamiento por encima de 72 bytes.
- Sesiones opacas de ocho horas: cookie HttpOnly, token aleatorio de 256 bits y hash SHA-256 en MySQL. El rol se consulta desde la base en cada solicitud autenticada.
- Al desactivar una cuenta, cambiar sus permisos o recuperar su contraseña se revocan las sesiones.
- Tokens de recuperación de 20 minutos y un solo uso, guardados como hashes. Se envían en el fragmento de la URL y se retiran de la barra del navegador al abrir la pantalla.
- Límites de intentos y solicitudes guardados en MySQL para compartir estado entre procesos.
- Cookies Secure en producción, comprobación estricta de Origin en las escrituras y CORS para el origen configurado. Para producción conviene usar subdominios del mismo dominio para frontend y API, evitando restricciones de cookies de terceros.

## Datos y recursos

El servicio `learning` administra contenido y avance mediante nueve procedimientos. El acceso se deriva de pagos e inscripciones vigentes; los reembolsos conservan el historial, pero retiran el acceso que dependía de esa compra. Las listas de módulos y lecciones entregan metadatos paginados; el cuerpo completo se obtiene únicamente al abrir una lección autorizada. Consulta [Mis cursos y progreso](MIS_CURSOS_PROGRESO.md).

- INT para identificadores, DECIMAL(10,2) para precios y utf8mb4 para textos.
- Fechas de persistencia en UTC; presentación con zona America/Mexico_City.
- Pool de MySQL con cola acotada. Cada conexión inicializa su zona horaria mediante un procedimiento.
- Listados paginados; máximo 100 registros, sin ordenamientos provenientes de SQL enviado por HTTP.
- Los DTO de usuarios nunca devuelven hashes de contraseñas ni tokens.
- No hay caché de permisos o sesiones que pueda dejar accesos desactualizados.

## Pruebas

El módulo de reservas serializa las escrituras mediante un bloqueo del horario dentro de la transacción. Conserva snapshots del precio, título y fechas, y calcula la disponibilidad excluyendo los apartados vencidos. Consulta [el diseño y las reglas](HORARIOS_RESERVAS.md).

`npm test` cubre validaciones, parametrización, alcance de procedimientos, permisos HTTP y ocultación de detalles internos. No sustituye las pruebas sobre MySQL real.

`npm run test:integration` crea bases temporales independientes y verifica los procedimientos, restricciones de la cuenta de ejecución, Unicode, cargas de inyección SQL, revocación de sesiones, recuperación de contraseña, horarios y reservas simultáneas. Necesita un servidor accesible y credenciales administrativas de desarrollo.

## Openpay personalizado en sandbox

Formulario propio en React → Openpay.js para tokenización y dispositivo antifraude → API privado para generar el cargo. El servidor toma el importe histórico de la reserva y confirma el resultado mediante la API y las notificaciones verificadas. El retorno de 3D Secure vuelve a consultar el cargo; ningún parámetro del navegador confirma inscripciones.

Las llaves privadas están exclusivamente en el backend. Los servicios propios no reciben PAN ni CVV. La orden se persiste antes del cargo y un timeout se concilia sin repetir el POST. La confirmación comparte el bloqueo del horario con las reservas y ajustes de cupo. Consulta [el flujo, las reglas y la configuración](OPENPAY_SANDBOX.md).

Las revisiones se resuelven mediante una reasignación transaccional o una devolución total autorizada por superadministrador. La resolución es única por pago y guarda motivo, actor y fechas. La solicitud de devolución se confirma en MySQL antes del POST al proveedor y se concilia con evidencia de Openpay, sin reenviar operaciones inciertas. Las reasignaciones crean una inscripción nueva y enlazan la reserva original; los horarios se bloquean en orden ascendente. Consulta [el diseño de resoluciones](RESOLUCIONES_PAGOS.md).

## Correo de recuperación

El servicio protegido `mailer.passwordReset` conserva el contrato del flujo de autenticación y utiliza Gmail por SMTP cifrado para el portafolio sin dominio propio. La configuración se centraliza en mail-settings; el remitente se deriva de la cuenta autenticada. Los errores SMTP se sanitizan, se acotan los tiempos de conexión y no se reintenta tras un resultado incierto, porque SMTP no ofrece idempotencia. `mail:verify` comprueba conexión y autenticación sin enviar mensajes. La respuesta pública de recuperación sigue siendo genérica.

Resend conserva su adaptador opcional con fetch nativo, endpoint fijo HTTPS, clave del backend e idempotencia derivada del hash del token. Reutiliza cuerpo y referencia en reintentos acotados de fallos transitorios; no repite rechazos permanentes ni cuotas agotadas.

Los procedimientos de recuperación, su vigencia y la revocación de sesiones permanecen vigentes. Las pruebas usan proveedores simulados, un servidor SMTP en loopback y MySQL real sin enviar mensajes externos; `file` conserva el buzón aislado de desarrollo. No se añadió una cola durable ni un webhook de entrega; la aceptación del proveedor no equivale a entrega en la bandeja. Consulta [Gmail y Netlify](CORREO_GMAIL.md) y [Resend opcional](CORREO_RESEND.md).

## Identidad de Google

React usa el botón oficial de Google Identity Services. Moleculer verifica la credencial con google-auth-library; no confía en un correo o identificador proporcionado por el navegador. La configuración pública del cliente se obtiene del backend. Un nonce y una cookie HttpOnly de cinco minutos ligan el intento al navegador; la transacción consume el desafío una sola vez y crea una sesión propia de ocho horas. El JWT no se persiste ni se registra.

La vinculación exige reautenticar con la contraseña actual y conservar la misma sesión. El procedimiento comprueba de nuevo contraseña, sesión y actividad antes de asociar la identidad. No se fusionan cuentas por coincidencia del correo ni se cambian los roles. Las cuentas nuevas son alumnos y tienen password_hash NULL hasta que establezcan una contraseña mediante la recuperación existente.

Las migraciones 012–016 y siete procedimientos implementan los desafíos, la identidad, la vinculación, el acceso y el límite técnico. Los identificadores internos son INT y el sub de Google es VARCHAR con comparación binaria. El bloqueo se realiza por identidad y las claves únicas impiden duplicados; la limpieza acotada se completa antes de bloquear usuarios. El desafío de acceso vigente se puede recuperar con la misma cookie sin prolongar su fecha. Las tres operaciones POST comparten 60 solicitudes por IP y ventana de un minuto, controladas por un procedimiento transaccional; los límites anteriores de cinco solicitudes ya no se consultan. La comprobación de contraseña mantiene cinco fallos por cuenta o IP en quince minutos. Consulta [el diseño y la configuración](LOGIN_GOOGLE.md).
