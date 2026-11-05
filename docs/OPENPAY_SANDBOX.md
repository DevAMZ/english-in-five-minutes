# Checkout personalizado con Openpay sandbox

El checkout incorpora también Paynet, SPEI, Alipay, opciones MSI y puntos verificadas, y logos oficiales. Consulta [la ampliación de métodos de pago](METODOS_PAGO_OPENPAY.md) para sus reglas de vigencia, devoluciones y plazos habilitados. Los apartados de tarjeta siguientes conservan el detalle del flujo original.

El formulario de tarjeta pertenece a English in Five Minutes y está hecho con componentes React JSX. Openpay.js crea un token directamente desde el navegador; Moleculer recibe únicamente el identificador de la reserva, el token y el identificador antifraude. El servidor toma el alumno y el importe de MySQL mediante procedimientos. No se almacenan tokens, números completos de tarjeta, CVV ni respuestas completas de Openpay. Solo se conservan la marca y los últimos cuatro dígitos.

Esta implementación admite exclusivamente sandbox. Cambiar `OPENPAY_SANDBOX=false` deshabilita los pagos; no habilita producción. Las llaves privadas permanecen en `apps/api/.env`, excluido de Git. El endpoint público de configuración devuelve la llave pública, el identificador del comercio, el modo sandbox y los métodos habilitados cuando la configuración es válida; nunca entrega llaves privadas.

## Preparación y uso local

1. Completa `OPENPAY_MERCHANT_ID`, `OPENPAY_PUBLIC_KEY` y `OPENPAY_PRIVATE_KEY` en `apps/api/.env`; conserva `OPENPAY_SANDBOX=true`.
2. Ejecuta `npm run db:setup` para aplicar las nuevas migraciones y `npm run db:check` para comprobar la cuenta de aplicación.
3. Arranca con `npm run dev`. Si ya estaba ejecutándose el API cuando cambiaste `.env`, reinícialo.
4. Inicia sesión en `http://127.0.0.1:5173`, elige un horario y aparta un lugar.
5. En Mi cuenta → Mis reservas, selecciona «Completar inscripción» y utiliza una tarjeta de prueba publicada por Openpay. Nunca uses una tarjeta real en esta etapa.
6. Si Openpay solicita 3D Secure, selecciona «Continuar con mi banco». Al volver, el sitio consulta el cargo con el servidor; los parámetros de la URL no confirman un pago.
7. Consulta el historial en Mi cuenta → Mis pagos o en Administración → Pagos. Las inscripciones con pago confirmado tienen un comprobante imprimible; el diálogo de impresión del navegador permite guardarlo como PDF. Los casos en revisión muestran el detalle y el motivo; no emiten ese comprobante.

Datos usados satisfactoriamente en la prueba sandbox de esta entrega: tarjeta pública Visa `4111 1111 1111 1111`, vencimiento `12/29`, CVV `110` y titular ficticio. El simulador 3D Secure aceptó `12345`. Son datos de prueba: no sustituyas estos datos por una tarjeta o código bancario real. La disponibilidad de casos de prueba depende de Openpay; consulta también sus fuentes oficiales al cambiar de escenario.

## Estados y confirmación

| Estado          | Comportamiento                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| En verificación | Se envió una solicitud cuyo resultado todavía no se conoce. Se consulta a Openpay antes de permitir otro intento.                     |
| En proceso      | Openpay reconoce el cargo y sigue procesándolo o solicita verificación bancaria.                                                      |
| Pagado          | Openpay confirmó el cargo y se confirmó la inscripción dentro de una transacción con bloqueo del horario.                             |
| Rechazado       | Un rechazo explícito permite iniciar otro intento mientras siga vigente el apartado. Cada intento tiene una referencia distinta.      |
| En revisión     | Se conserva el cargo y su motivo para seguimiento administrativo. No se fuerza una inscripción ni se devuelve dinero automáticamente. |

Un pago tardío confirma la inscripción si todavía hay cupo. Si el cupo se agotó, queda en revisión. También queda en revisión cuando el alumno canceló, el horario ya comenzó o cambiaron el curso o sus fechas respecto de la reserva original. Desactivar el horario conserva el derecho de pago del apartado existente. Estas reglas fueron aprobadas antes de activarse. Las reservas confirmadas cuentan como lugares comprometidos y protegen las fechas del horario.

El importe, la moneda, la orden, el tipo de transacción y el identificador del cargo se verifican con la API autenticada de Openpay. Una diferencia de importe o moneda no confirma una inscripción. Una respuesta de otra orden no se aplica. Si el alumno tiene otra reserva activa o existe otro intento que necesita seguimiento, el pago queda en revisión para evitar inscripciones o cobros duplicados.

El panel permite consultar y conciliar los pagos pendientes, reasignar revisiones a otros horarios del mismo curso y solicitar devoluciones totales por un superadministrador. Consulta [las resoluciones y reembolsos](RESOLUCIONES_PAGOS.md). Los contracargos, reembolsos parciales y facturas fiscales requieren sus reglas propias. Los comprobantes identifican claramente la operación como prueba sandbox.

## Idempotencia y concurrencia

`sp_payment_begin` bloquea el horario y la reserva, y crea como máximo un intento en proceso para esa reserva. Una restricción única actúa como protección adicional. La orden se confirma en MySQL **antes** de enviar el cargo. El token no se guarda.

Ante timeout, reinicio o respuesta ambigua, no se repite el POST del cargo. La conciliación busca por `order_id` con `limit=2` o consulta el identificador ya conocido. Que una consulta no encuentre un cargo inmediatamente no demuestra que nunca se haya creado: se conserva el intento en verificación para seguimiento. No hay reintentos automáticos de cobro ni autorización manual para marcar un pago como confirmado.

`sp_payment_apply` bloquea primero el horario, después la reserva y finalmente el pago, igual que el resto de escrituras de cupo. Las notificaciones repetidas no duplican inscripciones ni eventos de confirmación. La cuenta de ejecución conserva únicamente `EXECUTE`; todas las operaciones de datos de los servicios pasan por procedimientos preparados y una lista cerrada de nombres.

Los listados de compras y pagos admiten paginación con máximo de 100 registros por solicitud. El panel filtra por alumno, correo, curso, referencia y estado. Los índices cubren propietario, estado, referencia, cargo y reserva.

## Notificaciones webhook

Endpoint: `POST /api/webhooks/openpay`.

El webhook público ya está registrado y verificado en sandbox. Se completó una inscripción desde Netlify con 3D Secure, comprobante, notificación real y repetición idempotente de callbacks. Consulta [la verificación publicada y las adaptaciones del receptor](VERIFICACION_OPENPAY_PUBLICADO.md).

Para registrarlo en Openpay se necesita un **dominio público con HTTPS y certificado válido**; `127.0.0.1` no es accesible desde sus servidores. No se publica un túnel ni se expone el equipo automáticamente. Mientras trabajas en local, «Consultar estado» concilia directamente con la API sandbox.

Configura `OPENPAY_WEBHOOK_USER` y `OPENPAY_WEBHOOK_PASSWORD` con valores exclusivos para esta integración. Registra ese mismo usuario y contraseña en la autenticación Basic del webhook de Openpay. Los eventos utilizados son `charge.created`, `charge.succeeded`, `charge.failed`, `charge.cancelled` y `charge.refunded`.

La ruta del webhook es independiente de las rutas del navegador: exige Basic y no usa una sesión ni depende del encabezado Origin. Esta excepción no elimina la protección de origen del resto del API. Cada notificación de cargo provoca una consulta autenticada a Openpay; no se confía en el importe, la orden ni el estado recibido en el cuerpo. Las notificaciones de órdenes desconocidas no modifican reservas.

Si Openpay envía un código de verificación, se guarda mediante un procedimiento y solo un superadministrador puede verlo en Administración → Pagos para terminar el alta. No aparece en la respuesta pública ni en los logs.

## Pruebas

```powershell
npm test
npm run test:integration
npm run build
```

Las pruebas automatizadas usan MySQL real con bases temporales independientes y un proveedor simulado para reproducir timeouts, duplicados, falsificación de webhooks, rechazos, diferencias de importe y concurrencia. No hacen cargos externos al ejecutar la suite habitual. Las pruebas reales con Openpay sandbox se documentan por separado en `VERIFICACION.md`.

Para repetir la revisión visual sin modificar los datos personales, `node apps/api/scripts/openpay-preview.mjs` prepara una base temporal y un API en el puerto 3401. El contexto de acceso de la cuenta ficticia se guarda únicamente en `.local/openpay-preview.json`. En otra terminal, desde `apps/web`, ejecuta `$env:VITE_API_BASE='http://127.0.0.1:3401/api'` y después `npm run dev -- --host 127.0.0.1 --port 5174 --strictPort`. La vista usa el proveedor sandbox real y un curso temporal de $1.00 MXN. Al terminar, escribe `stop` y pulsa Enter en la terminal del API temporal para eliminar su base y cuenta; detén también el Vite temporal. El sitio habitual de los puertos 5173/3400 continúa usando su configuración original.

Fuentes oficiales consultadas: [API de Openpay México](https://documents.openpay.mx/docs/api/index.html) y [Openpay.js: tokenización y antifraude](https://github.com/open-pay/openpay-js).
