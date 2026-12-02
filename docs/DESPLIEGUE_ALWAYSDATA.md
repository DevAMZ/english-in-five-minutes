# API publicado en Alwaysdata

Para publicar la actualización de evaluaciones y documentos PDF, usa [la guía actual de publicación](PUBLICAR_EVALUACIONES_PDF.md). El resto de este archivo conserva las comprobaciones históricas; las revisiones y cifras que aparecen abajo no describen una actualización ejecutada hoy.

El alojamiento gratuito `englishinfiveminutes` ya ejecuta el API públicamente por HTTPS y recibe solicitudes firmadas desde [el frontend de Netlify](https://english-in-five-minutes.netlify.app/). Se verificaron salud, catálogo, login, cookie segura y revocación de sesión a través del dominio final.

URL de comprobación: [salud del API](https://englishinfiveminutes.alwaysdata.net/api/health).

## Acceso y archivos

Se verificó la huella ED25519 del servidor contra la captura del panel:

```text
SHA256:5i/vJYokzNsnXAeHkwzEm+3kxPQWwsRzwXFPQ7oOvNI
```

La conexión exige esa identidad y usa una clave exclusiva del proyecto. La clave privada y `known_hosts` se conservan en `.local/deploy/ssh`, fuera de Git. No se necesitó compartir la contraseña de Alwaysdata.

Desde la raíz del proyecto se puede usar la configuración local preparada:

```powershell
ssh -F .local/deploy/ssh/config eifm-alwaysdata
```

Se fijó `KexAlgorithms=curve25519-sha256` para evitar un error de compatibilidad observado en `ssh-keyscan` de OpenSSH para Windows 9.5. La comprobación de identidad no se desactiva en las conexiones autenticadas.

| Ruta remota                                                          | Uso                                                                      |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `/home/englishinfiveminutes/apps/eifm/releases/ca54efb`              | Código de la revisión Git ca54efb e instalación de dependencias del API. |
| `/home/englishinfiveminutes/apps/eifm/current`                       | Enlace a esa revisión.                                                   |
| `/home/englishinfiveminutes/apps/eifm/shared/alwaysdata-runtime.env` | Configuración privada del servidor.                                      |
| `/home/englishinfiveminutes/apps/eifm/shared/aiven-ca.pem`           | CA para verificar MySQL.                                                 |
| `/home/englishinfiveminutes/apps/eifm/start-api.sh`                  | Arranque de Node.js con límite de heap de 128 MB.                        |

El código se empaquetó desde Git, sin `.git`, dependencias locales ni archivos privados. Las dependencias se instalaron en Linux con el archivo de bloqueo existente:

```sh
npm ci --omit=dev --workspace=@eifm/api --include-workspace-root=false --no-audit --no-fund
```

La configuración remota contiene el usuario MySQL limitado a `EXECUTE`, Gmail, el identificador público de Google y Openpay sandbox. No contiene `DB_ADMIN_PASSWORD` ni credenciales de las semillas. La carpeta privada tiene permisos `700`, y el archivo de entorno y la CA, `600`. Los archivos están fuera de `www`.

## Comprobaciones realizadas

- Node.js 24.22.1 y npm 11.19.1 disponibles.
- 64 pruebas unitarias y HTTP aprobadas en Node.js 24, con ejecución secuencial y proveedores simulados. Estas pruebas no cargaron la configuración privada de producción.
- `db:check` correcto desde Alwaysdata hacia Aiven con TLS y el usuario limitado.
- Gmail real: conexión cifrada y autenticación SMTP correctas, sin enviar mensajes.
- Moleculer en modo producción: salud de MySQL, catálogo paginado con acentos, rechazo del panel sin sesión, rechazo de origen ajeno y configuración pública de Google correctos por HTTP interno.
- Comando de arranque real comprobado con dirección y puerto locales de prueba: el API respondió con MySQL conectado y se cerró mediante SIGTERM al terminar.
- Openpay conservado en sandbox. No se hicieron cargos ni reembolsos durante esta etapa.
- Instalación de 53 MB y RSS de aproximadamente 123 MB durante el diagnóstico conjunto. Es una medida puntual; no garantiza el consumo bajo carga.

La instancia temporal se cerró al terminar. No quedó un proceso iniciado por SSH para simular un servicio permanente.

## Sitio activado

En **Web → Sites**, el sitio 1095314 quedó configurado como **Node.js**, con la dirección `englishinfiveminutes.alwaysdata.net`, Node.js 24, directorio `apps/eifm/current` y este comando:

```sh
/bin/sh /home/englishinfiveminutes/apps/eifm/start-api.sh
```

En Environment se configuró `HOST=::` para escuchar en IPv6. El panel asignó el puerto 8100 mediante `PORT`. El script también admite `IP` como alternativa para la dirección. El supervisor de sitios de Alwaysdata administra el proceso.

Comprobaciones públicas realizadas:

- `/api/health`: HTTP 200, `status=ok` y `database=connected`.
- `/api/courses?limit=2`: HTTP 200, dos resultados y total de tres cursos.
- Panel sin sesión: HTTP 401.
- Inicio de sesión con el superadministrador recién creado en Aiven: HTTP 200 y cookie `__Host-eifm_session` con `HttpOnly`, `Secure` y `Path=/`.
- Consulta de sesión y dashboard autenticado: HTTP 200.
- Cierre de sesión: HTTP 200; reutilizar la cookie anterior devuelve HTTP 401 en el dashboard.
- Configuración de Google: únicamente `enabled` y `clientId`, con la integración habilitada. Un POST con origen ajeno devuelve HTTP 403.

Estas comprobaciones se hicieron con un cliente HTTP, sin imprimir contraseñas ni cookies. La sesión de comprobación quedó revocada. No prueban todavía las cookies desde el navegador de Netlify ni el acceso real con Google en ese origen.

## Conexión con Netlify activa

El código se actualizó a ca54efb para verificar el proxy firmado de Netlify y su IP de cliente. Se conservó la revisión anterior como respaldo. El usuario reinició el sitio y la comprobación pública confirmó HTTP 200 para acceso directo y firma válida, y HTTP 403 para una firma falsa. También se comprobó el proxy real de Netlify.

`APP_URL` y `WEB_ORIGIN` apuntan a `https://english-in-five-minutes.netlify.app`. El usuario reinició el sitio después del cambio y confirmó el alta del origen en Google Cloud. El proxy `/api`, la IP reenviada, la sesión por HTTP y los enlaces generados por la plantilla de recuperación quedaron comprobados.

El acceso con Google real, los correos con enlaces finales y los pagos sandbox deberán probarse otra vez desde la web publicada. No se consideran verificados por los diagnósticos internos.

Fuentes: [SSH de Alwaysdata](https://help.alwaysdata.com/en/docs/web-hosting/remote-access/ssh/), [claves SSH](https://help.alwaysdata.com/en/docs/web-hosting/remote-access/ssh/use-keys/), [sitios Node.js](https://help.alwaysdata.com/en/docs/web-hosting/languages/nodejs/configuration/) y [npm ci](https://docs.npmjs.com/cli/v11/commands/npm-ci/).
