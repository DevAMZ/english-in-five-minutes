# Resoluciones y reembolsos de pagos en revisión

Esta etapa permite cerrar una revisión mediante una reasignación o un reembolso total en **Openpay sandbox**. Las reglas fueron aprobadas antes de implementarse: mismo curso, horario futuro con cupo, devolución total solo por superadministrador, motivo obligatorio y una única resolución por pago.

## Uso desde el panel

1. Abre Administración → Pagos y filtra por «En revisión».
2. Selecciona «Ver pago». El detalle conserva la causa original de la revisión y los datos del cargo.
3. Para reasignar, selecciona «Reasignar horario», elige otro horario del mismo curso y escribe el motivo. Un administrador o superadministrador puede confirmar esta operación.
4. Para devolver, un superadministrador selecciona «Reembolsar en sandbox», escribe el motivo y confirma la devolución total. El importe no se captura: se obtiene mediante una consulta autenticada a Openpay.
5. El historial muestra responsable, motivo, fecha, nueva reserva o referencia del reembolso. El alumno también puede consultar el resultado desde Mi cuenta → Mis pagos.

La selección de horarios está paginada: muestra cinco opciones por página y el API admite como máximo 100. Aplica las reglas vigentes de reservas: horario activo, futuro, del curso original, con lugares disponibles y sin otra reserva vigente del alumno en ese horario. Al confirmar, MySQL vuelve a comprobar el cupo dentro de una transacción.

## Reasignación e historial

El servidor vuelve a consultar el cargo. La reasignación requiere un pago completado, sin devoluciones, cuyo importe y moneda coincidan con lo reservado. Una diferencia de importe o moneda puede resolverse mediante el reembolso total del cargo verificado.

Se conserva la reserva original con su precio, título y fechas históricos. Se crea una reserva confirmada en el nuevo horario utilizando el precio ya pagado; la resolución enlaza ambas. El detalle y el comprobante muestran el horario asignado y mantienen el contexto original. Los apartados originales todavía vigentes se cancelan al completar la reasignación.

Los horarios se bloquean en orden ascendente antes de la reserva y el pago. Esto serializa reasignaciones, ajustes de cupo y nuevas reservas. La restricción única de resolución por pago impide que un reembolso y una reasignación ganen simultáneamente.

## Reembolsos y resultados inciertos

El API consulta el cargo por su identificador, valida su orden y obtiene el importe real antes de registrar la solicitud. La devolución se solicita por el total de ese cargo, incluso cuando el motivo de revisión era una diferencia con el precio esperado. El cliente no puede enviar importes, monedas, identificadores del proveedor, actores ni estados.

`sp_refund_begin` registra y confirma una única operación en MySQL **antes** de llamar a Openpay. Solo el proceso que creó esa operación puede enviar el POST de devolución. Las llamadas repetidas con el mismo motivo devuelven la operación existente. Intentar cambiar el motivo o elegir otra resolución genera un conflicto y conserva el historial original.

La devolución queda completada únicamente al obtener evidencia de Openpay: cargo y orden correctos, objeto de devolución con identificador propio, salida de tipo `refund`, moneda e importe total coincidentes y estado `completed`. Una respuesta parcial o inconsistente no completa la operación. Una devolución que Openpay ya había aplicado se concilia sin enviar otro POST.

Ante timeout, reinicio, rechazo o respuesta ambigua se conserva «Reembolso en verificación». «Consultar estado» o un webhook autenticado vuelve a consultar el cargo y su devolución. La mera ausencia de una devolución en una consulta no garantiza que el POST anterior nunca se haya ejecutado: **no se habilitan reenvíos automáticos, reasignaciones ni borrado del intento**. Si Openpay no llega a confirmar el resultado, el caso necesita seguimiento con el proveedor. No existe una acción para marcarlo como devuelto sin evidencia o para forzar un segundo reembolso.

Una devolución confirmada cambia el pago a «Reembolsado» y libera un apartado original que todavía estuviera vigente. Se conserva su historial. Una notificación atrasada de cargo completado no vuelve a confirmar una inscripción reembolsada.

La etapa opera sobre pagos en revisión. Las devoluciones de inscripciones ordinarias ya confirmadas, los reembolsos parciales, los contracargos y las facturas fiscales requieren sus propias reglas y quedan fuera de este flujo. Los endpoints del proveedor permanecen fijados al host de sandbox y `OPENPAY_SANDBOX=false` bloquea estas acciones.

## Datos, API y pruebas

Las migraciones 009–011 añaden la resolución, los importes observados y la compatibilidad con el estado reembolsado. Todos los identificadores son INT, los importes DECIMAL y los textos utf8mb4. La cuenta de ejecución conserva únicamente EXECUTE; los servicios utilizan CALL preparados y nombres de procedimientos permitidos.

| Ruta                                         | Uso                                                              |
| -------------------------------------------- | ---------------------------------------------------------------- |
| `GET /api/admin/payments/:orderId/schedules` | Selección paginada de horarios del curso original                |
| `POST /api/admin/payments/:orderId/reassign` | Resolver con `scheduleId` y `reason`                             |
| `POST /api/admin/payments/:orderId/refund`   | Resolver con `reason` y `confirm: true`; solo superadministrador |
| `POST /api/payments/:orderId/refresh`        | Consultar a Openpay y conciliar sin reenviar la devolución       |

Las pruebas habituales usan MySQL real en bases temporales y un proveedor simulado para controlar concurrencia y fallos. Incluyen veinte reasignaciones para tres lugares, repetición de resoluciones, conflicto entre reasignar y reembolsar, permisos, motivo, inyección SQL, importes manipulados, devolución parcial, eventos falsificados y timeout con reinicio de Moleculer. Una prueba adicional contra el sandbox real confirmó la devolución total del cargo ficticio de $1.00 MXN utilizado en la etapa anterior.

Fuente oficial: [Openpay México, devolver un cargo](https://documents.openpay.mx/docs/api/index.html#devolver-un-cargo).
