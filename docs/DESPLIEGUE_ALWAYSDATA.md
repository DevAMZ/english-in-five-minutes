# API preparado en Alwaysdata

El alojamiento gratuito `englishinfiveminutes` ya contiene una copia del API y sus dependencias. El sitio público Node.js todavía no está activado; las comprobaciones HTTP se hicieron desde el propio servidor mediante un puerto temporal de loopback. Netlify sigue pendiente.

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
| `/home/englishinfiveminutes/apps/eifm/releases/36d5619`              | Código de la revisión Git 36d5619 e instalación de dependencias del API. |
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

## Activación pendiente del sitio

En **Web → Sites** hay que revisar el sitio existente y configurar el tipo **Node.js**, su dirección HTTPS y el comando de arranque:

```sh
/bin/sh /home/englishinfiveminutes/apps/eifm/start-api.sh
```

El script requiere la dirección y el puerto asignados por Alwaysdata mediante `HOST` y `PORT`; también admite `IP` como alternativa para la dirección. No hay que inventar un puerto ni usar los valores locales. El supervisor de sitios de Alwaysdata administrará el proceso.

`APP_URL` y `WEB_ORIGIN` tienen provisionalmente la dirección de Alwaysdata para los diagnósticos de producción. Se sustituirán por la URL HTTPS real de Netlify antes de probar el acceso y los enlaces de recuperación desde el sitio final. Todavía faltan el proxy `/api`, la identificación fiable de IP detrás de los proxies, las cookies y los orígenes autorizados de Google en el entorno público.

El acceso con Google real, los correos con enlaces finales y los pagos sandbox deberán probarse otra vez desde la web publicada. No se consideran verificados por los diagnósticos internos.

Fuentes: [SSH de Alwaysdata](https://help.alwaysdata.com/en/docs/web-hosting/remote-access/ssh/), [claves SSH](https://help.alwaysdata.com/en/docs/web-hosting/remote-access/ssh/use-keys/), [sitios Node.js](https://help.alwaysdata.com/en/docs/web-hosting/languages/nodejs/configuration/) y [npm ci](https://docs.npmjs.com/cli/v11/commands/npm-ci/).
