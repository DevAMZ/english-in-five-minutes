# Etapas del proyecto

## Primera etapa: identidad, acceso y catálogo

Código disponible: estructura Git, React JSX, Moleculer, SQL versionado, login, recuperación, perfil, roles, usuarios, catálogo, edición de cursos, dashboard inicial y bitácora.

Para dar esta etapa por verificada: conectar MySQL, aplicar migraciones y semillas, ejecutar la integración y comprobar en el navegador registro, login, recuperación y administración con datos reales.

## Segunda etapa: horarios y reservas

Procedimientos para horarios, cupos y reservas, control de concurrencia y apartados de 15 minutos. Bloquear cambios de horarios con inscripciones y reducciones de cupo incompatibles. Probar reservas simultáneas contra MySQL.

## Tercera etapa: Openpay personalizado

Checkout React, Openpay.js, antifraude, cargos sandbox por API, 3D Secure, consulta del cargo, notificaciones verificadas, idempotencia durable y conciliación. Calcular precios en el servidor y preservar sus valores históricos. Compras del alumno y comprobantes.

## Cuarta etapa: experiencia y publicación

Rutas de aprendizaje y progreso, contenido adicional del sitio, indicadores de compras, pruebas de recorridos completos y despliegue. Conectar el repositorio remoto, Netlify para React y alojamiento para Moleculer/MySQL. Configurar SMTP real, HTTPS y copias de seguridad.

No se da por completada una etapa porque su interfaz exista: se comprueba también su persistencia, permisos y manejo de errores.
