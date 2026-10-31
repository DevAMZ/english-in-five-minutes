# Publicación de React en Netlify

El usuario confirmó que su cuenta GitHub es `DevAMZ`. El conector de GitHub estaba vinculado a otra cuenta; se autenticó Git local con DevAMZ y se comprobó la identidad mediante la API oficial antes de preparar la subida. El proyecto de Netlify será independiente del portafolio `alex-portfolio-2002` que ya existe en su equipo.

## Repositorio e importación

El repositorio [DevAMZ/english-in-five-minutes](https://github.com/DevAMZ/english-in-five-minutes) ya está creado como privado y la rama `main` está subida. Las ramas de trabajo usan `feature/`, `fix/` o `docs/`. Antes de subir se revisaron los 20 commits previos para detectar credenciales del entorno y patrones de claves privadas; no se encontraron coincidencias.

En Netlify: **Add new project → Import an existing project → GitHub**. Selecciona el repositorio del proyecto y conserva el plan Free. La configuración versionada en `netlify.toml` define:

| Campo                  | Valor                |
| ---------------------- | -------------------- |
| Rama de publicación    | `main`               |
| Directorio base        | Raíz del repositorio |
| Comando de compilación | `npm run build`      |
| Directorio publicado   | `apps/web/dist`      |
| Node.js                | 24                   |
| URL del API para React | `/api`               |

La importación y el despliegue real de Netlify todavía requieren comprobación. Antes de publicarlo hay que conocer su URL final y configurar los valores privados y el origen del API.

## Proxy firmado y credenciales

Netlify reenvía `/api/*` a `https://englishinfiveminutes.alwaysdata.net/api/:splat` mediante una reescritura 200, antes de la ruta general de React. El navegador usa su propio dominio para API y cookies. No se hace una redirección del navegador al servidor externo.

La regla utiliza `signed = "NETLIFY_PROXY_SECRET"`. Su valor está en `.local/deploy/netlify.env`, excluido de Git, y debe configurarse como variable privada en Netlify con alcance **Runtime**; si la interfaz permite todos los alcances, esa opción incluye Runtime. El mismo secreto se configura exclusivamente en el servidor del API. No utiliza prefijo `VITE_` y no se escribe en `netlify.toml`.

MySQL, Gmail, las claves privadas de Openpay y las credenciales administrativas permanecen fuera de Netlify y de React. Netlify solo necesita el secreto de su proxy; el API conserva sus credenciales privadas en Alwaysdata.

El API verifica la firma HS256 con `jose`, emisor `netlify`, caducidad, URL del sitio y contexto de producción. Solo entonces utiliza `x-nf-client-connection-ip` para los límites por IP ya aprobados. Las cabeceras sin firma no sustituyen la IP del socket. Una firma presente e inválida recibe HTTP 403. El valor de esa firma no autentica al alumno: las sesiones, los permisos y la protección de origen siguen siendo obligatorios.

No se acepta una firma para otro sitio o para deploy previews. No se añaden consultas SQL a los servicios; los contadores siguen usando sus procedimientos almacenados existentes.

El API de Alwaysdata ya ejecuta la revisión ca54efb, con 71 pruebas unitarias/HTTP aprobadas también en Node.js 24. El usuario reinició el sitio y se comprobó por HTTPS que una solicitud directa y una firma válida de prueba reciben HTTP 200, y una firma falsa recibe HTTP 403. La firma de esta comprobación se generó con el secreto privado del proyecto; todavía falta verificar las solicitudes que envíe realmente Netlify.

## Origen final y pruebas pendientes

Cuando Netlify asigne la URL del proyecto:

1. Configurar `APP_URL` y `WEB_ORIGIN` del API con esa URL HTTPS exacta y reiniciar el sitio de Alwaysdata de forma controlada.
2. Añadir ese origen a los orígenes JavaScript autorizados del cliente Google existente, sin ruta ni barra final.
3. Comprobar desde el dominio Netlify salud, catálogo, rutas de React al recargar, login, cookie segura, dashboard, cierre de sesión y revocación.
4. Comprobar la firma real que envía Netlify y la IP usada por el límite, sin registrar secretos, cookies ni tokens.
5. Verificar Google en navegador, recuperación con un enlace al frontend final, reservas, pagos y reembolsos sandbox. Conservar Openpay sandbox.

El frontend no se considera verificado únicamente porque termine la compilación. Los despliegues y el tráfico consumen la cuota gratuita de Netlify.

Fuentes: [proxy y firma de Netlify](https://docs.netlify.com/manage/routing/redirects/rewrites-proxies/), [cabecera de IP documentada por Netlify](https://answers.netlify.com/t/upcoming-change-stripping-exposed-netlify-headers-from-function-and-proxy-requests/52665) y [verificación de JWT con jose](https://github.com/panva/jose/blob/main/docs/jwt/verify/interfaces/JWTVerifyOptions.md).
