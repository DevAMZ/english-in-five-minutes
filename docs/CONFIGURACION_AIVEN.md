# Preparación de MySQL en Aiven

La actualización de evaluaciones y documentos PDF se realiza con [la guía actual de publicación](PUBLICAR_EVALUACIONES_PDF.md). No ejecutes las pruebas `test:integration:aiven` para esta versión: las pruebas nuevas exigen MySQL local. Las cifras, migraciones y verificaciones del resto de este archivo son históricas.

El usuario confirmó en los paneles MySQL con plan Free-1-1gb en Aiven y el alojamiento `englishinfiveminutes` con plan Free a 0 € en Alwaysdata. La conexión real se verificó contra MySQL 8.4.11 con TLS activo. Las 72 pruebas de integración pasaron en bases temporales de Aiven; después se aplicaron las 16 migraciones y las semillas en la base remota. El API ya está publicado y conectado al frontend de Netlify; consulta [el estado completo](DESPLIEGUE_NETLIFY.md).

## Archivo privado separado

Se preparó `apps/api/.env.aiven` sin modificar `apps/api/.env`. Ambos están excluidos de Git. La plantilla versionada es `apps/api/aiven.env.example`. El nuevo archivo contiene una contraseña aleatoria para el usuario de aplicación `eifm_cloud_app`; no es la contraseña administrativa del proveedor.

En Aiven, abre el servicio y entra en **Overview → Connection information → MySQL**. Copia al archivo `.env.aiven`:

| Dato del panel | Variable                                |
| -------------- | --------------------------------------- |
| Host           | `DB_HOST`                               |
| Port           | `DB_PORT`                               |
| User           | `DB_ADMIN_USER`, normalmente `avnadmin` |
| Password       | `DB_ADMIN_PASSWORD`                     |

Conserva `DB_PASSWORD`, `DB_USER`, `DB_ACCOUNT_HOST`, `DB_TLS` y `DB_TLS_CA_FILE` como se prepararon. Escribe la contraseña administrativa entre comillas dobles, especialmente si contiene `#` o espacios. No compartas contraseñas ni URI completas en el chat.

Descarga **CA Certificate** desde la información de conexión y guarda el archivo como:

```text
C:\Users\alexb\Documents\MyPersonalProject\.local\certificates\aiven-ca.pem
```

La carpeta ya está preparada y está excluida de Git. Aiven utiliza una CA propia del proyecto para MySQL. [Certificados de Aiven](https://aiven.io/docs/platform/concepts/tls-ssl-certificates) y [datos de conexión](https://aiven.io/docs/products/mysql/howto/connect-from-mysql-workbench).

## Diagnóstico antes de modificar la base

Desde la raíz del proyecto:

```powershell
npm run db:probe:aiven
```

Este comando abre la conexión administrativa, consulta la versión y comprueba que MySQL confirme TLS. No crea tablas, cuentas ni procedimientos y no imprime contraseñas. Un certificado ausente, ilegible o mal formado detiene la preparación. La conexión exige una cadena de confianza válida y verifica la identidad del servidor.

Los comandos terminados en `:aiven` seleccionan el archivo remoto solo dentro de su proceso. No cambian las variables de la terminal ni el archivo local. Por tanto, `npm run dev`, `npm run db:check` y `npm run test:integration` conservan su entorno local habitual.

## Migraciones y pruebas posteriores

Después de verificar la conexión y los permisos del servicio, estos comandos permiten preparar y comprobar la base remota:

```powershell
npm run test:integration:aiven
npm run db:setup:aiven
npm run db:check:aiven
```

Las pruebas crean bases y usuarios temporales con nombres aleatorios `eifm_test_*` y los eliminan al terminar. No usan `DB_NAME` como base de pruebas. Comprueban los procedimientos, permisos, inyección SQL, Unicode, reservas concurrentes, Google, pagos y reembolsos con proveedores simulados; no envían correos reales ni crean cargos reales.

La preparación aplica las migraciones existentes a `DB_NAME`, sin alterar las ya aplicadas. Crea el usuario de aplicación con `EXECUTE`; los servicios siguen usando procedimientos parametrizados. Si el proveedor rechaza crear cuentas o conceder permisos, debe resolverse esa compatibilidad antes de publicar. No se sustituye el usuario de ejecución por el administrador como solución.

Para crear el superadministrador remoto, completa después `BOOTSTRAP_ADMIN_EMAIL` y `BOOTSTRAP_ADMIN_PASSWORD` en `.env.aiven` y ejecuta:

```powershell
npm run db:seed:aiven
```

Esta es una base nueva: no copia automáticamente cuentas, sesiones ni contraseñas de MySQL local. Las semillas no cambian contraseñas de usuarios que ya existan.

## Publicación pendiente

`.env.aiven` está destinado a preparar la base, con `NODE_ENV=development` y `MAIL_TRANSPORT=file`. No es la configuración final del API público. El despliegue debe usar otra configuración privada con HTTPS, Gmail, Google, Openpay sandbox, host y puerto del alojamiento, y el usuario de MySQL limitado a `EXECUTE`. El servidor del API no necesita las credenciales administrativas de migración.

`API_ENV_FILE` admite una ruta absoluta o relativa a `apps/api`. Una selección explícita inexistente falla; no recurre al `.env` local. `DB_TLS_CA_FILE` se resuelve con relación al archivo de entorno seleccionado. Las variables que el servidor ya suministre tienen prioridad sobre el archivo. La publicación completa y sus pruebas se describen en [la propuesta de alojamiento](ALOJAMIENTO_GRATUITO.md).

## Resultado de la preparación

Verificados `db:probe:aiven`, `test:integration:aiven`, `db:setup:aiven`, `db:check:aiven` y `db:seed:aiven`. La base remota tiene 16 migraciones, un superadministrador activo y tres cursos publicados. El usuario `eifm_cloud_app` ejecuta procedimientos y recibe rechazo al intentar consultar directamente `users`.

Se levantó una instancia temporal local de Moleculer contra Aiven y se completaron por HTTP el acceso con la nueva cuenta remota, la consulta del dashboard y del catálogo, y el cierre de sesión. La sesión de comprobación se revocó y la instancia temporal se cerró. Esto verifica el API con MySQL remoto; todavía no demuestra el funcionamiento desde Alwaysdata ni Netlify.

Los datos que el usuario escribió inicialmente en la plantilla se trasladaron al archivo privado y se retiraron de la plantilla antes de guardar los cambios en Git. El certificado descargado se copió desde Descargas a la ruta privada indicada. El `.env` local se conserva.
