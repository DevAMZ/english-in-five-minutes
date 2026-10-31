# Alojamiento gratuito para el portafolio

Revisión: 31 de octubre de 2026. Esta propuesta conserva React JSX, Moleculer, MySQL y Gmail. La compatibilidad se revisó en documentación oficial y en la configuración del proyecto. MySQL en Aiven ya está preparado y verificado, y el API de Alwaysdata responde públicamente por HTTPS. Falta conectar el frontend en Netlify.

## Combinación propuesta

| Parte                  | Servicio               | Plan y límites relevantes                                             |
| ---------------------- | ---------------------- | --------------------------------------------------------------------- |
| React compilado        | Netlify Free           | 300 créditos mensuales, con límite estricto y sin recarga automática. |
| API de Moleculer       | Alwaysdata Free        | Uso personal, 256 MB de RAM, ¼ de CPU y 1 GB de almacenamiento.       |
| MySQL y procedimientos | Aiven for MySQL Free   | Un nodo, 1 CPU, 1 GB de RAM, 1 GB de disco y hasta 76 conexiones.     |
| Correo                 | Cuenta Gmail existente | Conservar Nodemailer, SMTP cifrado y la contraseña de aplicación.     |

El alojamiento sería de $0 dentro de esos planes. Se usarían las direcciones gratuitas de los proveedores; no hace falta comprar un dominio. Selecciona explícitamente **Free** al registrar los servicios, en lugar de una prueba de pago.

Fuentes: [Netlify Free](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/), [planes de Alwaysdata](https://www.alwaysdata.com/en/offers/) y [MySQL gratuito de Aiven](https://aiven.io/docs/products/mysql/concepts/mysql-free-tier).

## Alcance y disponibilidad

Esta opción corresponde a una demostración personal para entrevistas, con Openpay en sandbox. **Alwaysdata Free prohíbe el uso comercial**, incluidas ventas reales. También suspende cuentas por falta de acceso al panel: cada 120 días durante el primer año; después, cada seis meses hasta los cuatro años y una vez al año posteriormente. No se deben añadir tareas artificiales para evitar suspensiones. [Condiciones de suspensión](https://help.alwaysdata.com/en/docs/admin-billing/profile/suspension/).

Alwaysdata permite registrarse sin tarjeta. Las cuentas sin tarjeta ni pagos tienen un modo restringido, con filtros HTTP más estrictos y posibles límites en su propio SMTP. El proyecto utilizaría Gmail externo, cuya conexión todavía hay que comprobar desde esa cuenta. [Registro gratuito](https://www.alwaysdata.com/en/hosting-saas/) y [modo restringido](https://help.alwaysdata.com/en/docs/admin-billing/profile/restricted-mode/).

Aiven no requiere tarjeta y su plan gratuito no caduca por finalizar una prueba. Puede apagar servicios sin actividad, con aviso, y permite encenderlos de nuevo. No incluye SLA ni soporte. Sus límites son apropiados para una demostración pequeña; no aseguran disponibilidad continua. [Condiciones de Aiven Free](https://aiven.io/docs/products/mysql/concepts/mysql-free-tier).

Netlify pausa los proyectos cuando se agotan los créditos gratuitos. El uso comprende despliegues, tráfico y otros recursos; no equivale a visitas ilimitadas. [Límite de Netlify Free](https://www.netlify.com/pricing/personal-vs-free/).

## Compatibilidad con el código actual

Alwaysdata admite Node.js 22. El API se publicaría como sitio Node.js, con la dirección y el puerto asignados por el proveedor mediante `HOST` y `PORT`. Su documentación indica que los puertos de salida están abiertos: esto permite plantear la conexión al MySQL externo y a Gmail por SMTP. Es una compatibilidad documentada; aún falta medir memoria, arranque y conexiones reales con Moleculer. [Configuración de Node.js](https://help.alwaysdata.com/en/docs/web-hosting/languages/nodejs/configuration/) y [red de Alwaysdata](https://help.alwaysdata.com/en/docs/technical-specifications/network/).

La base incluida en Alwaysdata es MariaDB. **No se usaría**, porque el proyecto exige MySQL y ya tiene migraciones verificadas para ese motor. [Motores incluidos](https://www.alwaysdata.com/en/).

Aiven documenta los permisos `CREATE ROUTINE`, `ALTER ROUTINE` y `EXECUTE`. Esto permite conservar los procedimientos almacenados y separar el usuario de migraciones del usuario de ejecución. En la instancia real ya se verificaron creación y ejecución de procedimientos y un usuario de aplicación sin acceso directo a las tablas. No debe ejecutarse el API con la cuenta administrativa. [Usuarios y permisos de Aiven](https://aiven.io/docs/products/mysql/howto/manage-service-users).

## Variables de entorno

- **Local:** conservar `apps/api/.env` como está, fuera de Git.
- **Servidor del API:** configurar sus propias variables de MySQL remoto, Gmail, Google y Openpay sandbox. Usar variables privadas del proveedor o un archivo privado fuera de los directorios públicos. No subir el `.env` local completo.
- **Netlify:** compilar React con la configuración pública necesaria. Las variables `VITE_*` llegan al navegador: nunca deben contener contraseñas de MySQL, SMTP, secretos de sesión ni claves privadas de Openpay. [Variables de Vite](https://vite.dev/guide/env-and-mode).
- `APP_URL` y `WEB_ORIGIN` apuntarán a la URL HTTPS final de Netlify. El host y el puerto MySQL serán los de Aiven; `127.0.0.1` solo corresponde a la instalación local.
- Añadir la URL final de Netlify a los orígenes JavaScript autorizados del cliente Google existente. Su ID es público; sus credenciales privadas, si existieran, permanecen en el servidor.

## Preparación pendiente antes de publicar

1. Crear las cuentas Free de Alwaysdata y Aiven, y un servicio **MySQL Free**. Guardar las credenciales únicamente en configuración privada. No activar un plan de pago.
2. Verificar la versión MySQL, los permisos administrativos y la creación del usuario de aplicación con `EXECUTE`. Ejecutar las migraciones en una base nueva y las pruebas de integración en otra base temporal, sin tocar la base local.
3. Configurar TLS MySQL con validación del certificado y la CA proporcionada por Aiven. Ya se verificó la carga de CA mediante `DB_TLS_CA_FILE`, con verificación de identidad, selección de entorno separado y comandos para diagnóstico, migraciones y pruebas contra MySQL 8.4.11 real. Consulta [la configuración de Aiven](CONFIGURACION_AIVEN.md). Nunca desactivar la validación para resolver errores de conexión.
4. Instalar las dependencias del servidor para Linux y arrancar una sola instancia del API. Medir el consumo real contra los 256 MB y el espacio de instalación; no compilar React en ese servidor pequeño.
5. Preparar una ruta `/api/*` en Netlify hacia el API, antes de la ruta general de React, conservando el prefijo `/api`. Verificar cookies, recuperación, protección de origen y CORS. La configuración actual de Netlify todavía no contiene ese proxy. [Reescrituras y proxy](https://docs.netlify.com/manage/routing/redirects/rewrites-proxies/).
6. Adaptar y probar la identificación de IP detrás del proxy: el gateway actual usa la IP del socket. No confiar ciegamente en cabeceras enviadas por cualquier cliente ni hacer que todos los alumnos compartan un único límite por IP del proxy.
7. Comprobar Gmail desde el alojamiento con `npm run mail:verify` y después completar una recuperación real con la cuenta personal. Un puerto abierto no garantiza que Google acepte inmediatamente el acceso desde un servidor nuevo.
8. Verificar login normal y Google, roles, horarios, reservas concurrentes, pagos y reembolsos sandbox, webhook público, reinicios y copias de seguridad. Solo entonces dar el despliegue por funcional.

Los pasos 1–3 ya se comprobaron con la instancia MySQL real. Continúan pendientes los pasos 4–8 para el entorno publicado. La investigación inicial solo cambió documentación; posteriormente se preparó y verificó la configuración separada de Aiven sin modificar el `.env` local ni las migraciones existentes.

## Opciones que no encajan con el SMTP actual

| Servicio     | Motivo                                                                                                                                                                                                                                                                                 |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Render Free  | Bloquea la salida por los puertos SMTP 25, 465 y 587. [Cambio oficial](https://render.com/changelog/free-web-services-will-no-longer-allow-outbound-traffic-to-smtp-ports).                                                                                                            |
| Railway Free | SMTP saliente está reservado para Pro o superior. [Red de salida](https://docs.railway.com/networking/outbound-networking).                                                                                                                                                            |
| Koyeb        | Aunque tiene una instancia Free, su alta requiere tarjeta y su documentación de facturación contempla autorización bancaria y cobro proporcional del plan seleccionado. No lo elijo para este despliegue con presupuesto cero. [Facturación](https://www.koyeb.com/docs/faqs/pricing). |

## Siguiente paso

Las cuentas Free de Alwaysdata y Aiven ya están creadas, MySQL está preparado y el API está publicado por HTTPS. Sigue publicar React en Netlify, configurar los orígenes y el proxy, y verificar el recorrido completo desde el navegador. GitHub todavía requiere crear y añadir el repositorio remoto.
