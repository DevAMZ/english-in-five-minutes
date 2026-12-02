# Publicar evaluaciones y documentos PDF

Guía para que el usuario publique la actualización ya probada en local. El orden es **GitHub → respaldo y migraciones de Aiven → API en Alwaysdata → una publicación de Netlify**. Los comandos remotos de esta guía son instrucciones para ejecutar después; preparar este archivo y los commits locales no los ejecuta.

El panel académico de alumnos queda fuera de esta actualización. No se copian a Aiven las cuentas, reservas, pagos, avances o constancias de prueba de MySQL local.

La preparación local del 1 de diciembre de 2026 terminó con 96 pruebas de backend, 131 de integración y 29 de interfaz aprobadas, y compilación web correcta. También se verificó en un paquete aislado de Git la instalación de dependencias del API sin desarrollo y la generación de PDF con heap de 128 MB. Los pasos remotos de esta guía siguen pendientes de ejecución por el usuario; la instalación en Linux se comprueba en Alwaysdata antes de activar la carpeta nueva.

## 1. Subir los commits a GitHub

Abre PowerShell en la raíz:

```powershell
Set-Location 'C:\Users\alexb\Documents\MyPersonalProject'
git status --short
git log -2 --oneline
```

El estado debe estar limpio. Los commits de implementación y documentación ya se preparan localmente en `feature/course-assessments`; no hace falta volver a usar `git add` o `git commit` para estos mismos cambios.

Antes del siguiente bloque, comprueba que English in Five Minutes sigue en **Stopped builds** en Netlify. Mantén también detenido el portafolio. Subir a GitHub y publicar en Netlify son acciones distintas; con builds detenidos, un push no crea un build del sitio. [Documentación de Netlify](https://docs.netlify.com/build/configure-builds/stop-or-activate-builds/).

Ejecuta los comandos uno por uno. Si falla cualquiera, no ejecutes los siguientes:

```powershell
git push -u origin feature/course-assessments
git switch main
git pull --ff-only origin main
git merge --ff-only feature/course-assessments
git push origin main
```

Estos comandos suben la rama de trabajo y después actualizan `main` sin reescribir historia. Si `--ff-only` falla porque hay otros cambios, detente y revisa la divergencia; no uses `--force`, `reset --hard` ni reemplaces los cambios remotos. El portafolio pertenece a otro repositorio y no se modifica.

## 2. Respaldar Aiven

Antes de aplicar migraciones, abre tu conexión de **Aiven** en MySQL Workbench y usa **Server → Data Export**. Selecciona la base indicada en `DB_NAME` de `apps/api/.env.aiven`, incluye estructura y datos, procedimientos/funciones, triggers y eventos, y elige un archivo SQL independiente. Guárdalo dentro de `.local/backups/`, fuera de Git, y comprueba que terminó correctamente. No exportes por error la base de `127.0.0.1`.

También puedes usar `mysqldump` desde PowerShell. Los valores de host, puerto y base se toman de `.env.aiven`; sustituye los tres ejemplos. La contraseña se introduce únicamente cuando el programa la solicite, no dentro del comando:

```powershell
New-Item -ItemType Directory -Force '.local/backups' | Out-Null
$eifmAivenHost = 'COPIA_AQUI_DB_HOST_DE_ENV_AIVEN'
$eifmAivenPort = 0 # Sustituye por DB_PORT de .env.aiven.
$eifmAivenDatabase = 'COPIA_AQUI_DB_NAME_DE_ENV_AIVEN'
$eifmBackupPath = Join-Path (Resolve-Path '.local/backups').Path ('aiven-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.sql')
$eifmCaPath = (Resolve-Path '.local/certificates/aiven-ca.pem').Path
& 'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqldump.exe' --host=$eifmAivenHost --port=$eifmAivenPort --user=avnadmin --password --ssl-mode=VERIFY_IDENTITY --ssl-ca=$eifmCaPath --single-transaction --routines --triggers --events --no-tablespaces --set-gtid-purged=OFF --column-statistics=0 --result-file=$eifmBackupPath $eifmAivenDatabase
if ($LASTEXITCODE -ne 0) { throw 'El respaldo falló. No apliques migraciones.' }
Get-Item -LiteralPath $eifmBackupPath | Select-Object Name, Length
```

Si `DB_ADMIN_USER` es distinto de `avnadmin`, usa el valor real. No compartas el respaldo: contiene datos privados. `--result-file` evita que PowerShell recodifique el SQL y `VERIFY_IDENTITY` conserva la comprobación TLS. Un archivo parcial o vacío no cuenta como respaldo terminado. [Respaldo con mysqldump de Aiven](https://aiven.io/docs/products/mysql/howto/migrate-database-mysqldump).

## 3. Aplicar las migraciones en Aiven

Desde la misma PowerShell, con el respaldo terminado y `.env.aiven` y su certificado ya configurados:

```powershell
npm run db:probe:aiven
npm run db:setup:aiven
npm run db:check:aiven
```

Ejecuta uno por uno y continúa únicamente si cada comando termina correctamente. No hace falta crear otro servicio, otra base o un plan de pago.

`db:setup:aiven` comprueba los checksums, omite migraciones ya aplicadas e instala solo las pendientes. Si la base conserva la etapa publicada anterior, añadirá:

- `021_assessments_schema.sql` y `022_assessments_procedures.sql`: evaluaciones, intentos y procedimientos.
- `023_documents_schema.sql` y `024_documents_procedures.sql`: constancias, solicitudes de correo, vistas, procedimientos y trigger de devolución.

No edites esas migraciones ni borres sus registros. MySQL no revierte todo el DDL como una sola transacción: si aparece un error a mitad de la aplicación, detente y conserva el mensaje sin credenciales para revisarlo; no continúes el despliegue ni borres objetos a mano.

No ejecutes `db:seed:aiven` para esta actualización: la cuenta administrativa y los cursos existentes se conservan. Tampoco copies tu `.env` local al servidor. Los comandos `:aiven` seleccionan `.env.aiven` solo dentro de su proceso; `npm run dev` sigue utilizando el entorno local.

La regresión se ejecuta con `npm run test:integration:local`, con bases temporales y proveedores simulados. **No uses `test:integration:aiven` para esta versión**: las pruebas nuevas de evaluaciones/documentos exigen MySQL local. Las verificaciones remotas antiguas descritas en otras guías son registros históricos, no requisitos de esta publicación.

## 4. Empaquetar y subir el API a Alwaysdata

Permanece en `main` después del paso 1. El paquete contiene código y manifiestos de Git, no archivos privados ni `node_modules` de Windows:

```powershell
$eifmRelease = (git rev-parse --short=12 HEAD).Trim()
$eifmArchive = ".local/deploy/eifm-$eifmRelease.tar.gz"
New-Item -ItemType Directory -Force '.local/deploy' | Out-Null
git archive --format=tar.gz --output=$eifmArchive HEAD package.json package-lock.json apps/api apps/web/package.json shared database
if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar el paquete.' }
tar -tzf $eifmArchive
scp -F .local/deploy/ssh/config $eifmArchive eifm-alwaysdata:apps/eifm/
if ($LASTEXITCODE -ne 0) { throw 'No se pudo subir el paquete.' }
Write-Output "Anota esta revisión para el siguiente paso: $eifmRelease"
ssh -F .local/deploy/ssh/config eifm-alwaysdata
```

La configuración SSH privada ya existente utiliza la clave del proyecto y valida la huella del servidor. Si no está disponible o cambia la huella, detente y comprueba los datos en el panel; no desactives `StrictHostKeyChecking`.

**Incluye `shared/`**: el backend importa `shared/assessments.mjs`. El manifiesto web se incluye para mantener la estructura del monorepo; este paquete no instala ni publica el frontend. PDFKit y las fuentes se instalarán como dependencias del API en Linux. Subir únicamente los archivos `service.js` dejaría la actualización incompleta.

## 5. Instalar la revisión en Alwaysdata

Los siguientes comandos son para la terminal **SSH de Alwaysdata**, no PowerShell. Sustituye `PEGA_LA_REVISION_DE_12_CARACTERES` por la revisión que imprimió el paso anterior:

```sh
set -eu
eifm_release='PEGA_LA_REVISION_DE_12_CARACTERES'
test "${#eifm_release}" -eq 12
case "$eifm_release" in *[!0-9a-f]*) echo 'Revisión no válida'; exit 1;; esac
eifm_base='/home/englishinfiveminutes/apps/eifm'
test -f "$eifm_base/eifm-$eifm_release.tar.gz"
test -L "$eifm_base/current"
mkdir "$eifm_base/releases/$eifm_release"
tar -xzf "$eifm_base/eifm-$eifm_release.tar.gz" -C "$eifm_base/releases/$eifm_release"
cd "$eifm_base/releases/$eifm_release"
export NODEJS_VERSION=24
npm ci --omit=dev --workspace=@eifm/api --include-workspace-root=false --no-audit --no-fund
API_ENV_FILE="$eifm_base/shared/alwaysdata-runtime.env" node apps/api/scripts/database.mjs check
node --max-old-space-size=128 apps/api/scripts/pdf-preview.mjs
```

Esto instala una carpeta nueva y comprueba la conexión del usuario de aplicación. El último comando genera documentos ficticios para verificar PDFKit, QR y fuentes con el mismo límite de heap del arranque; no emite constancias en MySQL ni envía correos. El API anterior sigue activo mientras se prepara esta carpeta.

Si la carpeta de la revisión ya existe o cualquier comando falla, no borres nada ni cambies `current`: revisa el error. No uses `npm update` para resolverlo, porque cambiaría versiones ajenas al lockfile.

La configuración privada permanece en `/home/englishinfiveminutes/apps/eifm/shared/alwaysdata-runtime.env`. Para esta actualización no hay claves nuevas. Conserva `NODE_ENV=production`, `MAIL_TRANSPORT=smtp`, `OPENPAY_SANDBOX=true`, la conexión TLS, el secreto del proxy y estas URL:

```text
APP_URL=https://english-in-five-minutes.netlify.app
WEB_ORIGIN=https://english-in-five-minutes.netlify.app
```

No reemplaces el archivo remoto con `.env.aiven`, que tiene permisos administrativos de migración y correo a archivos. El API remoto debe seguir con el usuario MySQL limitado a `EXECUTE` y Gmail SMTP ya configurado.

### Activar el API nuevo

Solo si los comandos anteriores terminaron correctamente, en la misma sesión SSH:

```sh
eifm_previous=$(readlink -f "$eifm_base/current")
test -d "$eifm_previous"
printf '%s\n' "$eifm_previous" > "$eifm_base/previous-release.txt"
ln -s "$eifm_base/releases/$eifm_release" "$eifm_base/current-next-$eifm_release"
mv -Tf "$eifm_base/current-next-$eifm_release" "$eifm_base/current"
exit
```

Después, en **Alwaysdata → Web → Sites → englishinfiveminutes.alwaysdata.net**, pulsa **Restart**. Conserva tipo Node.js 24, directorio `apps/eifm/current`, comando `/bin/sh /home/englishinfiveminutes/apps/eifm/start-api.sh`, `HOST=::` y el `PORT` asignado por el panel. No arranques otro servidor de producción con `npm run dev` o `nohup`. [Configuración Node.js de Alwaysdata](https://help.alwaysdata.com/en/docs/web-hosting/languages/nodejs/configuration/).

Desde PowerShell puedes comprobar salud una vez:

```powershell
Invoke-RestMethod 'https://englishinfiveminutes.alwaysdata.net/api/health'
```

Debe indicar estado correcto y base conectada. Si falla, mira los logs del sitio y no publiques el frontend todavía. La salud confirma conectividad; la descarga del PDF y el resto del recorrido se comprueban en el paso 7.

## 6. Publicar una vez en Netlify

Con `main` ya subida y el API nuevo funcionando:

1. Abre únicamente el proyecto **english-in-five-minutes** en Netlify. No cambies el portafolio.
2. En **Project configuration → Developer settings → Continuous deployment → Build settings → Configure**, cambia **Build status** de **Stopped builds** a **Active builds**. Si la interfaz muestra el botón **Activate builds** en Deploys, sirve para lo mismo.
3. Activar builds no publica por sí solo. Ve a **Deploys → Trigger deploy → Deploy site** una vez. No hagas otro push mientras estén activos, para no disparar otra compilación.
4. Espera a **Published** y comprueba que la revisión publicada corresponda a la `main` que acabas de subir.
5. Vuelve a **Stopped builds**. Esto detiene publicaciones nuevas y conserva el sitio ya publicado.

Conserva la configuración existente: Node.js 24, raíz del repositorio como base, `npm run build`, publicación en `apps/web/dist` y `VITE_API_BASE=/api`. `NETLIFY_PROXY_SECRET` sigue privado y disponible para Runtime. No importes `.env`, `.env.aiven`, claves de Gmail, MySQL o Openpay privado a Netlify y no cambies el proxy configurado en `netlify.toml`.

La publicación de producción consume créditos incluso cuando la inicias manualmente. Detener builds no elimina el consumo de las visitas y solicitudes del sitio. Esta guía busca agrupar la actualización en una publicación; no promete consumo cero. [Control de builds](https://docs.netlify.com/build/configure-builds/stop-or-activate-builds/).

## 7. Comprobar el resultado y preparar contenido

En el sitio publicado y con tu cuenta remota:

1. Inicia sesión y comprueba catálogo, panel y «Mis cursos».
2. Abre **Administración → Evaluaciones** y selecciona un curso. Las evaluaciones de ejemplo cargadas en MySQL local no se copian a Aiven: crea y publica el contenido que quieras usar desde este editor. Conserva o comprueba los módulos y lecciones remotos existentes.
3. Abre un comprobante de un pago sandbox ya confirmado y prueba la descarga antes de crear otro pago. Debe ser PDF real y mostrar los datos del servidor.
4. Con una cuenta que cumpla los requisitos, comprueba evaluación, emisión, descarga y consulta pública de la constancia. El QR nuevo debe apuntar al dominio Netlify, no a `127.0.0.1`.
5. Si decides probar **Enviar a mi correo** en el entorno publicado, el mensaje sí se enviará a tu Gmail registrado mediante el SMTP remoto. No es el buzón de archivos usado en local; solicita un envío por documento y comprueba el adjunto.
6. Confirma que Google, reservas, Paynet y SPEI sigan disponibles. Conserva Alipay desactivado y Openpay en sandbox. No vuelvas a registrar el webhook ni cambies los orígenes de Google: las URL de los servicios no cambiaron.

Los archivos PDF y la constancia local de «Administrador Principal» son datos de prueba y no se suben. Los fallos de contenido ausente se resuelven desde el editor, sin copiar la base local sobre Aiven. La semilla `db:seed:assessments` exige entorno local y no debe forzarse contra producción.

## Volver al API anterior si es necesario

Si el API nuevo falla, conserva los logs y vuelve al código anterior mediante SSH:

```powershell
ssh -F .local/deploy/ssh/config eifm-alwaysdata
```

En SSH:

```sh
set -eu
eifm_base='/home/englishinfiveminutes/apps/eifm'
eifm_previous=$(cat "$eifm_base/previous-release.txt")
case "$eifm_previous" in "$eifm_base"/releases/*) ;; *) echo 'Ruta anterior no válida'; exit 1;; esac
test -L "$eifm_base/current"
test -d "$eifm_previous"
ln -s "$eifm_previous" "$eifm_base/rollback-next"
mv -Tf "$eifm_base/rollback-next" "$eifm_base/current"
exit
```

Pulsa Restart en Alwaysdata. No borres tablas nuevas ni restaures la base automáticamente: volver al código anterior no debe eliminar pagos o avances guardados después del respaldo. Las migraciones de esta actualización añaden objetos y conservan las tablas anteriores.

No continúes haciendo publicaciones de prueba en Netlify si aún falla el API. Volver al API anterior no revierte la versión del frontend: conserva la referencia de la última publicación correcta y revisa ambas versiones antes de intentar otra actualización.
