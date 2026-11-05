# Métodos de pago de Openpay en sandbox

## Alcance

Estado vigente: tarjeta, Paynet y SPEI disponibles. Alipay está desactivado temporalmente por petición del usuario tras reproducir HTTP 502 en el endpoint externo `openapi.alipaydev.com/gateway.do`, incluso sin parámetros de compra. Su código se conserva para reactivarlo cuando se verifique el recorrido sandbox completo; no se reactiva automáticamente.

El checkout personalizado incorpora tarjeta, efectivo Paynet, transferencia SPEI y Alipay. La tarjeta permite seleccionar meses sin intereses y puntos únicamente cuando la información del proveedor los admite. Kueski Pay queda excluido por petición del usuario. Los cobros de producción continúan bloqueados.

Se conservan el precio histórico de la reserva, la autenticación, la verificación del cargo contra Openpay, los cupos, los casos en revisión y el acceso a Mis cursos. Emitir una referencia no confirma la inscripción ni concede acceso al aula.

## Reglas aprobadas

- Las referencias Paynet y SPEI se solicitan con vigencia de hasta 24 horas, limitada por el inicio del horario. El apartado conserva sus 15 minutos. Un pago posterior se confirma únicamente si cumple las reglas vigentes y hay cupo; en caso contrario pasa a revisión.
- Una reserva mantiene un único intento activo. Recargar reutiliza la orden y la referencia; cambiar de método, plazo o modalidad de puntos durante un intento activo se rechaza. Un resultado incierto nunca autoriza repetir el POST al proveedor.
- El vencimiento solicitado no equivale a una confirmación inmediata de cancelación bancaria. Se consulta el estado real; los eventos atrasados no revierten pagos confirmados y un pago tardío conserva las reglas de cupo y revisión.
- Los reembolsos automáticos de la API solo se solicitan para tarjetas. Los pagos por otros métodos que necesitan devolución permanecen en revisión hasta que un superadministrador registre la devolución externa completada, su motivo y el folio del comprobante. Este registro no transfiere dinero ni afirma que Openpay haya realizado la devolución.
- Los planes MSI admiten 3, 6, 9, 12 o 18 pagos en el código. Solo se activan los plazos verificados. El backend consulta el token en Openpay y oculta MSI para débito o tipo desconocido. Los mínimos adicionales del comercio son configurables y el emisor conserva la decisión final de aprobación.

## Tarjetas y mensualidades

Los logos originales de Visa, Mastercard, American Express y Carnet se sirven desde el proyecto. Sus fuentes están documentadas en `apps/web/public/payment-brands/SOURCES.md`. La marca reconocida por el SDK no se usa para deducir crédito o débito.

El formulario tokeniza directamente con Openpay y después consulta `/api/payments/card-options`. El servidor devuelve únicamente marca, tipo, últimos cuatro dígitos y opciones verificadas. Los números completos y el CVV no pasan al API de la academia ni se guardan en MySQL. Al preparar la tarjeta se limpian los campos sensibles. El token queda solo en memoria del formulario.

La petición de un cobro envía **un solo plazo**, elegido por el alumno:

```json
{
  "payment_plan": {
    "payments": 3
  }
}
```

No se envía `"3,6,9,12"` como si fuera un plazo. En las pruebas de esta API, omitir `payments_type` fue aceptado y la respuesta devolvió `payments_type: "without_interest"`. El backend vuelve a comprobar elegibilidad antes del cobro; el webhook exige que el plan recibido coincida con el solicitado antes de confirmar la inscripción.

Configuración privada:

```dotenv
OPENPAY_INSTALLMENTS=3,6,9,12
OPENPAY_INSTALLMENT_MINIMUMS={}
OPENPAY_ALIPAY_ENABLED=false
```

`OPENPAY_INSTALLMENTS` vacío desactiva MSI. `OPENPAY_INSTALLMENT_MINIMUMS` puede contener mínimos comunicados por el comercio/proveedor, por ejemplo un objeto por plazo; vacío no añade un mínimo propio de la academia. No se presentan importes inventados como condiciones bancarias. Los errores definitivos de promoción —incluidos 3201, 3203, 3204 y 3205— permiten volver al checkout sin dejar un intento incierto ni repetir un cargo.

El usuario confirmó que activó hasta 18 meses en Configuraciones del portal sandbox. En la prueba con la tarjeta ficticia de crédito, Openpay aceptó 3, 6, 9 y 12 meses por $1,299 MXN y devolvió el plan sin intereses. Para 18 meses devolvió HTTP 422, código 1003: `You don't have this payment plan configured`, también al probar $1,899 MXN. Por eso la configuración de esta entrega activa únicamente 3, 6, 9 y 12; 18 queda soportado en código para activarlo cuando el proveedor lo acepte. Los intentos aceptados llegaron a `charge_pending`; esto verifica la creación del plan y no equivale a autenticación bancaria o liquidación completada.

Las consultas reales del token clasificaron `4111 1111 1111 1111` como débito y `4242 4242 4242 4242` como crédito en esta cuenta sandbox. Se utilizaron mes 12, año 29 y CVV 110 para las pruebas ficticias. Estos ejemplos no sirven para cobros reales.

## Puntos

Se consulta `/tokens/{TOKEN_ID}/points` con la llave privada en el servidor. Si el proveedor rechaza la consulta, no hay saldo positivo o no puede verificarse, la opción se oculta. Se ofrece puntos y pesos; solo se ofrece pagar todo con puntos cuando el saldo consultado cubre el total. Los puntos no se combinan con MSI en esta entrega.

El servidor valida la evidencia `card_points` del cargo completado y conserva puntos usados, equivalente en MXN y leyenda del proveedor para el comprobante. No se confirma un cobro que afirme usar puntos sin esa evidencia. El saldo y la aplicación final siguen dependiendo del proveedor.

## Paynet, SPEI y Alipay

El API calcula el importe y el vencimiento. Paynet muestra la referencia y un código de barras; SPEI muestra banco, CLABE y referencia. Ambos permiten imprimir las instrucciones y consultar el estado. La URL del código de barras se restringe al host sandbox de Openpay y su ruta de códigos. Los enlaces de continuación se validan antes de mostrarse.

Alipay se habilita mediante configuración después de comprobar disponibilidad. Continúa mediante la URL de redirección devuelta por Openpay; el retorno del navegador nunca confirma el pago por sí solo. Su vencimiento se limita al apartado vigente y al inicio del horario.

Con `OPENPAY_ALIPAY_ENABLED=false`, el API omite Alipay de los métodos disponibles y rechaza intentos nuevos de ese método. Las pantallas ocultan su botón de continuación, conservando el historial y «Consultar estado» de intentos anteriores. Tarjeta, Paynet y SPEI mantienen sus flujos.

El número de tarjeta se presenta en grupos de cuatro dígitos y elimina caracteres ajenos a los números al escribir o pegar. Se limita a 16 dígitos y a 15 para los prefijos American Express 34/37, según los formatos de las marcas admitidas por el SDK usado. El formulario permite editar y borrar entre separadores; la tokenización recibe el número sin espacios. Se conservan las validaciones del SDK, la consulta de crédito/débito y las opciones MSI existentes. Esta corrección no modifica procedimientos ni requiere migraciones.

El código de seguridad exige exactamente tres dígitos para Visa, Mastercard y Carnet, y cuatro para American Express. El campo ajusta su longitud, patrón y ayuda visible según la marca y limita también el pegado a números. Al cambiar entre una tarjeta de tres y otra de cuatro dígitos de seguridad se limpia el código anterior para volver a capturarlo. Antes de tokenizar se comprueba nuevamente la longitud exacta y se conserva la validación del SDK. El CVV continúa viajando exclusivamente desde el navegador a Openpay, sin enviarlo al API propio ni guardarlo en MySQL.

Los eventos `charge.*` y `spei.received` autenticados consultan el cargo real; el cuerpo del webhook no decide orden, importe, estado, mensualidades ni método. El método del proveedor debe coincidir con el que se guardó al iniciar la orden.

## Persistencia y pruebas

Las migraciones nuevas 019–020 añaden el método, plazo, modalidad y evidencia de puntos, vigencia e instrucciones de pago, y el folio de devolución externa. Utilizan INT y procedimientos parametrizados. Las migraciones anteriores y los pagos históricos se conservan; los registros anteriores tienen tarjeta como método y una sola exhibición por defecto.

La suite pasó con **88 pruebas unitarias/HTTP y 90 de integración** en MySQL local. Las mismas 90 de integración pasaron en Aiven. Se comprobaron concurrencia al iniciar referencias, reutilización, prohibición de cambiar método, pagos tardíos, permisos, inyección SQL, evidencia de puntos, MSI, estados terminales y devolución externa idempotente. La revisión visual usa MySQL temporal y cobros simulados; la tokenización y consulta de tipo de tarjeta se hicieron con Openpay sandbox real.

También se generaron referencias y una URL Alipay contra la cuenta sandbox real: los tres métodos respondieron HTTP 200 con instrucciones válidas. No se realizaron pagos reales en tiendas o bancos. Los registros de prueba del proveedor se identifican como pruebas sandbox sin inscripción; sus identificadores se conservan únicamente en `.local`, fuera de Git.

Las 88 pruebas unitarias/HTTP también pasaron en Node.js 24.22.1 de Alwaysdata. Antes de activar la revisión se arrancó una instancia temporal con la configuración privada y MySQL real: salud, catálogo, rutas de aprendizaje protegidas, cuatro métodos sandbox, configuración MSI 3/6/9/12, rutas nuevas con autenticación y rechazo de origen ajeno. No se iniciaron cargos ni envíos de correo en ese diagnóstico.

## Publicación verificada

El 4 de noviembre de 2026 se activó la revisión `4aacdca021b2` del API en Alwaysdata, después del reinicio confirmado por el usuario. La configuración privada conserva los valores anteriores y añade MSI 3/6/9/12 y Alipay. Se preservaron la revisión anterior y un respaldo privado del entorno para recuperación.

Actualización posterior del mismo día: Alipay se pausó por petición del usuario, conservando el API `4aacdca021b2` y el resto de su configuración. Tras el reinicio se comprobaron públicamente los tres métodos activos. El frontend `ba03aa5`, bundle `/assets/index-C5fGFsbu.js`, incorpora el formato del número de tarjeta y oculta la continuación Alipay mientras está desactivado. La verificación específica está en [Verificación del proyecto](VERIFICACION.md#campo-de-tarjeta-y-pausa-de-alipay--4-de-noviembre-de-2026).

El frontend se publicó desde `main`, revisión `2b834ec`, en [English in Five Minutes](https://english-in-five-minutes.netlify.app/). Se comprobó que el bundle público `/assets/index-E4jjTOns.js` coincide con la compilación local y que los cuatro logos responden correctamente. Tanto el API directo como el proxy de Netlify devolvieron MySQL conectado, catálogo y los cuatro métodos sandbox. Las nuevas rutas de opciones de tarjeta y devolución externa rechazaron peticiones sin sesión con HTTP 401, y el origen ajeno se rechazó con HTTP 403.

La comprobación pública fue de lectura y permisos, sin iniciar sesión en la cuenta personal ni emitir cargos o correos. La validación visual autenticada y las transacciones de concurrencia corresponden a los entornos temporales documentados arriba; los intentos reales de MSI siguen pendientes de 3D Secure y no se presentan como pagos liquidados.

Fuentes: [API de Openpay](https://documents.openpay.mx/docs/api/index.html?javascript), [errores y promociones](https://documents.openpay.mx/docs/errors), [configuración de métodos y puntos](https://documents.openpay.mx/docs/woocommerce).
