# Publicación de React en Netlify

Para actualizar evaluaciones y PDF, sigue [la guía actual de publicación](PUBLICAR_EVALUACIONES_PDF.md), que conserva los builds detenidos hasta preparar MySQL y el API. Los resultados y pendientes que aparecen abajo son registros de etapas anteriores.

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

El usuario completó la importación y publicó [English in Five Minutes](https://english-in-five-minutes.netlify.app/). El proyecto ya se conecta al API de Alwaysdata mediante el proxy firmado. `APP_URL` y `WEB_ORIGIN` del servidor apuntan a `https://english-in-five-minutes.netlify.app`, sin barra final, y el usuario reinició el sitio para cargar esos valores.

## Proxy firmado y credenciales

Netlify reenvía `/api/*` a `https://englishinfiveminutes.alwaysdata.net/api/:splat` mediante una reescritura 200, antes de la ruta general de React. El navegador usa su propio dominio para API y cookies. No se hace una redirección del navegador al servidor externo.

La regla utiliza `signed = "NETLIFY_PROXY_SECRET"`. Su valor está en `.local/deploy/netlify.env`, excluido de Git, y debe configurarse como variable privada en Netlify con alcance **Runtime**; si la interfaz permite todos los alcances, esa opción incluye Runtime. El mismo secreto se configura exclusivamente en el servidor del API. No utiliza prefijo `VITE_` y no se escribe en `netlify.toml`.

MySQL, Gmail, las claves privadas de Openpay y las credenciales administrativas permanecen fuera de Netlify y de React. Netlify solo necesita el secreto de su proxy; el API conserva sus credenciales privadas en Alwaysdata.

El API verifica la firma HS256 con `jose`, emisor `netlify`, caducidad, URL del sitio y contexto de producción. Solo entonces utiliza `x-nf-client-connection-ip` para los límites por IP ya aprobados. Las cabeceras sin firma no sustituyen la IP del socket. Una firma presente e inválida recibe HTTP 403. El valor de esa firma no autentica al alumno: las sesiones, los permisos y la protección de origen siguen siendo obligatorios.

No se acepta una firma para otro sitio o para deploy previews. No se añaden consultas SQL a los servicios; los contadores siguen usando sus procedimientos almacenados existentes.

El API de Alwaysdata ejecuta la revisión ca54efb, con 71 pruebas unitarias/HTTP aprobadas también en Node.js 24. Se verificaron tanto firmas de diagnóstico como las solicitudes reales de Netlify. El frontend devuelve salud y catálogo desde Aiven a través del proxy, y el API conserva el rechazo de firmas inválidas.

## Comprobación del sitio publicado

Se completaron las siguientes comprobaciones:

1. Salud de MySQL y catálogo paginado por HTTPS desde el dominio Netlify: HTTP 200, dos resultados al solicitar `limit=2` y total de tres cursos.
2. Login del superadministrador remoto, cookie `__Host-eifm_session` con HttpOnly, Secure y Path=/, sesión y dashboard HTTP 200. Logout HTTP 200 y rechazo HTTP 401 al reutilizar la cookie revocada. La sesión de comprobación quedó cerrada.
3. Dashboard sin sesión HTTP 401 y POST con origen ajeno HTTP 403. Configuración pública de Google limitada a enabled/clientId.
4. Dos peticiones de preparación de Google con cabeceras de IP arbitrarias: Netlify sustituyó esas cabeceras y no creó contadores para las IP falsas. Se inspeccionaron únicamente los dos identificadores de prueba mediante la cuenta administrativa, sin imprimir IP reales, cookies ni tokens.
5. Rutas de React al recargar devueltas como HTML. Revisión visual en navegador: tres cursos con precios y acentos, formulario de acceso y botón oficial «Continuar con Google» visibles.
6. El usuario confirmó que guardó el origen final en Google Cloud. La configuración pública y el botón están comprobados; el acceso real con la cuenta de Google todavía debe confirmarse en el navegador del usuario.
7. Plantilla de recuperación renderizada con transporte simulado y un token de ejemplo: el enlace apunta al frontend final. No se envió correo ni se modificó ninguna contraseña.
8. Configuración de pagos entregada por Netlify en sandbox, sin clave privada. No se ejecutó ningún cargo o reembolso en esta etapa.
9. HTML y recursos JS/CSS publicados revisados sin encontrar contraseñas ni claves privadas del entorno.

Hubo un HTTP 502 transitorio inmediatamente después del reinicio; las comprobaciones siguientes del API directo y del proxy respondieron HTTP 200.

La captura sin credenciales de la página de acceso se conservó en `.local/previews/netlify-login-connected.png`, fuera de Git.

## Recorridos manuales pendientes

Quedan por confirmar desde el navegador del usuario el acceso real con Google, la entrega y uso de un correo con el enlace final y los recorridos de reservas, pagos y reembolsos sandbox desde Netlify. Las pruebas automatizadas existentes de esos módulos siguen aprobadas; no sustituyen la interacción con los proveedores desde el nuevo origen.

La base de Aiven es independiente de la local. La vinculación de Google que existía en MySQL local no se copió automáticamente: el superadministrador remoto debe entrar primero con su contraseña y vincular Google desde Mi cuenta si todavía no lo ha hecho.

El frontend no se considera verificado únicamente porque termine la compilación. Los despliegues y el tráfico consumen la cuota gratuita de Netlify.

Fuentes: [proxy y firma de Netlify](https://docs.netlify.com/manage/routing/redirects/rewrites-proxies/), [cabecera de IP documentada por Netlify](https://answers.netlify.com/t/upcoming-change-stripping-exposed-netlify-headers-from-function-and-proxy-requests/52665) y [verificación de JWT con jose](https://github.com/panva/jose/blob/main/docs/jwt/verify/interfaces/JWTVerifyOptions.md).
