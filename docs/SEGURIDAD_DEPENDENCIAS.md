# Corrección de dependencias de Moleculer

Revisión del 4 de noviembre de 2026. Se conserva Moleculer 0.15.2 y moleculer-web 0.11.0. La corrección utiliza `overrides` en el `package.json` raíz para fijar exclusivamente la cadena de dependencias de Moleculer:

- `glob`: 14.0.2.
- `minimatch`: 11.0.1.

Estas versiones corrigen [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) y [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249). Son compatibles con los Node.js 22 y 24 utilizados por el proyecto. El archivo de bloqueo registra las versiones e integridades de los paquetes.

No se utilizó `npm audit fix --force`: la reparación automática proponía cambiar Moleculer y su gateway a versiones anteriores de otra línea. Los servicios, las rutas HTTP, los procedimientos almacenados, las migraciones y los archivos privados de configuración se conservan.

## Verificación

- `npm audit`: cero vulnerabilidades reportadas, incluyendo dependencias de desarrollo.
- Instalación nueva con `npm ci --omit=dev --workspace=@eifm/api --include-workspace-root=false` en Alwaysdata: versiones corregidas instaladas y cero vulnerabilidades en la auditoría de producción.
- 73 pruebas unitarias y HTTP aprobadas en Windows con Node.js 22 y en Alwaysdata con Node.js 24. Las dos nuevas pruebas verifican la carga de servicios anidados por Moleculer y las opciones de búsqueda que utiliza su runner.
- 72 pruebas de integración aprobadas contra MySQL local, con bases y usuarios temporales independientes.
- Las mismas 72 pruebas de integración aprobaron también contra MySQL 8.4.11 de Aiven, incluyendo autenticación, Google, inyección SQL, cupos, concurrencia, pagos, webhooks y reembolsos con proveedores simulados.
- Compilación de React y formato de los archivos de código modificados correctos.
- Una instancia temporal del API corregido utilizó la configuración privada del servidor: MySQL con TLS, catálogo paginado, sesión anónima, permisos, origen y configuración pública de Google correctos. No se enviaron correos ni se iniciaron pagos externos durante esa comprobación.

Para repetir la auditoría, ejecutar `npm audit` desde la raíz. Para reproducir la instalación, utilizar el archivo de bloqueo con `npm ci`. Revisar estos overrides cuando una futura versión de Moleculer incorpore las correcciones directamente.

## Activación en Alwaysdata

La revisión de código preparada es `77907d931d6f`. Se instala en una carpeta independiente bajo `apps/eifm/releases`, conservando las revisiones previas como respaldo. La configuración privada y el certificado MySQL permanecen en `apps/eifm/shared`, fuera del código.

Después de apuntar `current` a la revisión validada, es necesario reiniciar el sitio Node.js desde **Web → Sites → Restart**. El proceso que ya estaba en ejecución mantiene las librerías cargadas hasta ese reinicio. Después se deben comprobar salud, catálogo y permisos mediante el proxy público de Netlify.

`current` apunta a la revisión corregida y verificada. El usuario confirmó el reinicio del sitio y las comprobaciones públicas posteriores aprobaron tanto en el API directo como a través del proxy de Netlify: salud HTTP 200 con MySQL conectado, catálogo paginado de dos resultados y total de tres cursos, sesión anónima correcta, dashboard anónimo rechazado con HTTP 401, configuración pública de Google correcta y origen ajeno rechazado con HTTP 403.

La auditoría de producción ejecutada en la revisión activa de Alwaysdata confirmó `glob` 14.0.2, `minimatch` 11.0.1 y cero vulnerabilidades reportadas. No se enviaron correos ni se iniciaron pagos para esta verificación posterior al reinicio.

Como el cambio afecta al API y no al frontend, el commit de documentación utiliza `[skip netlify]` para evitar una compilación pública innecesaria. El proxy y el frontend existentes se conservan.
