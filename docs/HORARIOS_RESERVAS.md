# Horarios, cupos y reservas

## Uso

1. Inicia sesión como administrador o superadministrador y abre `/admin/horarios`.
2. Selecciona **Nuevo horario**. Busca un curso, indica inicio, fin, cupo y estado. La búsqueda pagina los cursos; no descarga todo el catálogo.
3. Las fechas se capturan y muestran en **hora de Ciudad de México**. MySQL conserva los valores en UTC.
4. Los horarios activos y futuros de cursos publicados aparecen en el detalle público del curso.
5. Un usuario autenticado puede apartar un lugar durante **15 minutos**, sin generar cargos.
6. En **Mi cuenta → Mis reservas** se muestra el tiempo restante. El propietario puede cancelar un apartado vigente y liberar el lugar.
7. En `/admin/reservas` el equipo puede consultar el historial y filtrar por alumno, correo, curso, estado o un horario concreto.

La confirmación de inscripciones ocurre después de verificar el pago con Openpay sandbox. Ninguna ruta HTTP permite asignar `confirmed` desde el navegador. Los pagos tardíos confirman si hay cupo o pasan a revisión si se agotó; las cancelaciones, reprogramaciones e inicios de horario también requieren revisión. Consulta [la integración de pagos](OPENPAY_SANDBOX.md).

## Reglas aprobadas

- Fecha futura al crear o reprogramar un horario; fin posterior al inicio; cupo entero positivo dentro del rango de INT.
- Sin horarios exactamente duplicados para un mismo curso, independientemente de su estado.
- Una reserva activa por usuario y horario. Repetir la solicitud devuelve el apartado existente sin extender sus 15 minutos.
- Solo un curso publicado y un horario activo, futuro y con cupo permiten nuevos apartados.
- Cambiar el cupo no puede reducirlo por debajo de los lugares comprometidos.
- Con apartados vigentes o inscripciones, no se cambian el curso ni las fechas. Se permite ajustar el cupo y el estado.
- Desactivar un horario impide nuevos apartados y conserva los existentes.
- Solo el propietario cancela sus apartados vigentes. No se cancelan inscripciones confirmadas mediante esta operación.
- Precio, título y fechas originales se conservan en cada reserva aunque después cambie el curso o se reprograme el horario tras una cancelación.

## Persistencia y concurrencia

Las migraciones **003, 004 y 005** añaden tablas, índices, restricciones y procedimientos. Los servicios llaman únicamente procedimientos registrados con parámetros; el usuario de la aplicación sigue usando EXECUTE.

`sp_reservation_hold`, `sp_reservation_cancel` y la edición de un horario existente toman el bloqueo `FOR UPDATE` del mismo horario antes de consultar el cupo. Los apartados se serializan por horario, mientras que horarios diferentes pueden trabajar en paralelo. La primera lectura de la transacción de reserva es el bloqueo: así se evita contar un snapshot anterior mientras se espera a otra reserva.

MySQL cuenta como comprometidas las inscripciones confirmadas y los apartados cuyo vencimiento todavía está en el futuro. Un apartado vencido deja de ocupar lugar de inmediato, aunque no haya una tarea programada que cambie su estado físico. Los listados devuelven su estado efectivo como `expired`; al volver a reservar el mismo usuario, se persiste el vencimiento anterior antes de crear la nueva fila. La unicidad de la reserva activa también está protegida por un índice con columna generada.

Los listados son paginados, con un máximo de 100 registros. Los conteos de ocupación usan el índice por horario, estado y vencimiento. La cancelación conserva la fila y deja una entrada en la bitácora.

## Pruebas

```powershell
npm test
npm run test:integration
npm run build
```

La integración usa bases temporales independientes, nunca la base personal para los intentos maliciosos. Incluye:

- 20 solicitudes simultáneas para 3 lugares: exactamente 3 apartados y 17 rechazos por falta de cupo.
- Repeticiones simultáneas del mismo alumno sin duplicados ni ampliación del vencimiento.
- Cancelación y nueva reserva concurrentes.
- Liberación de apartados vencidos sin esperar 15 minutos en tiempo real: la fixture ajusta el reloj de vencimiento de sus filas temporales.
- Fechas, cupos, duplicados, permisos, propiedad de la cancelación, filtros e inyección SQL.
- Protección de horarios comprometidos e inscripciones confirmadas.
- Historial inmutable de precio, título y fechas.
- Recorrido HTTP con MySQL real: crear horario, consultar cupo, apartar, listar y cancelar.
