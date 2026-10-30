# Etapas del proyecto

## Primera etapa: identidad, acceso y catálogo

Código disponible: estructura Git, React JSX, Moleculer, SQL versionado, login, recuperación, perfil, roles, usuarios, catálogo, edición de cursos, dashboard inicial y bitácora.

MySQL conectado, migraciones y semillas aplicadas. Aprobadas 23 pruebas unitarias y HTTP y 13 de integración, incluido el recorrido HTTP de autenticación, recuperación y persistencia real. Verificado visualmente el panel con la cuenta personal de superadministrador, los tres cursos de ejemplo, los filtros, el formulario de edición, los usuarios, la bitácora y la sesión al recargar. Esta primera entrega queda verificada; las siguientes funcionalidades continúan en las etapas posteriores.

## Segunda etapa: horarios y reservas

Procedimientos para horarios, cupos y reservas, control de concurrencia y apartados de 15 minutos. Bloquear cambios de horarios con inscripciones y reducciones de cupo incompatibles. Probar reservas simultáneas contra MySQL.

## Tercera etapa: Openpay personalizado

Checkout React, Openpay.js, antifraude, cargos sandbox por API, 3D Secure, consulta del cargo, notificaciones verificadas, idempotencia durable y conciliación. Calcular precios en el servidor y preservar sus valores históricos. Compras del alumno y comprobantes.

## Cuarta etapa: experiencia y publicación

Rutas de aprendizaje y progreso, contenido adicional del sitio, indicadores de compras, pruebas de recorridos completos y despliegue. Conectar el repositorio remoto, Netlify para React y alojamiento para Moleculer/MySQL. Configurar SMTP real, HTTPS y copias de seguridad.

No se da por completada una etapa porque su interfaz exista: se comprueba también su persistencia, permisos y manejo de errores.
