# Openpay sandbox verificado en el sitio publicado

Verificación completada el 4 de noviembre de 2026 en `https://english-in-five-minutes.netlify.app`, con Moleculer en Alwaysdata y MySQL en Aiven. Todas las operaciones del proveedor se realizaron en sandbox con una tarjeta pública de prueba. No hubo cargos bancarios reales.

## Resultado

- Webhook registrado mediante la API sandbox y devuelto por Openpay con estado `verified`.
- Receptor: `https://englishinfiveminutes.alwaysdata.net/api/webhooks/openpay`.
- Eventos: `charge.created`, `charge.succeeded`, `charge.failed`, `charge.cancelled` y `charge.refunded`.
- Reserva creada desde el navegador con una cuenta ficticia independiente y un horario dedicado.
- Checkout personalizado: tokenización con Openpay.js, identificador antifraude y verificación 3D Secure mediante el simulador de Openpay.
- Pago de prueba de **$1,299.00 MXN** confirmado y reserva persistida como `confirmed` en MySQL. Se conservó el precio original del curso.
- Regreso al sitio publicado y comprobante imprimible con identificación visible de sandbox.
- Llegó una notificación real del proveedor con respuesta HTTP 200. La página de retorno también concilió el cargo: ambos caminos convergieron en una sola confirmación.
- Dos notificaciones adicionales, simultáneas y con estado, importe, moneda y orden falsos en el cuerpo, devolvieron HTTP 200. El receptor consultó el cargo real en Openpay y mantuvo el pago correcto, la reserva confirmada y exactamente un evento `payment.paid` en la bitácora.

## Compatibilidad del receptor

El alta real reveló que las comprobaciones iniciales de conectividad no siempre incluyen un evento `type`. El receptor ahora distingue esas comprobaciones de las notificaciones de cargo:

- GET y POST vacío requieren la misma autenticación Basic y no escriben datos ni confirman pagos.
- El JSON se analiza de forma estricta, con máximo de 64 KB, incluso si el remitente omite su Content-Type. Este ajuste se limita a la ruta exclusiva del webhook.
- Se admite la verificación identificada por su código, sin confundirla con un cargo.
- Los metadatos opcionales pueden ser nulos. Los eventos `charge.*` siguen exigiendo una transacción con identificador válido.
- Los errores de formato registran únicamente nombres permitidos de campos; no registran cuerpos, cabeceras de autenticación ni códigos de verificación.
- Las solicitudes sin autenticación o con credenciales falsas devolvieron HTTP 401. La consulta del código de verificación continúa protegida para superadministradores.

Las credenciales exclusivas del webhook se guardaron en la configuración privada de Alwaysdata, con permisos `600`, y en su copia local excluida de Git. Se preservaron las demás variables. No se añadió SQL a los servicios ni se modificaron migraciones o reglas de cupo, inscripción o devolución.

## Pruebas y cierre

- 78 pruebas unitarias y HTTP aprobadas en local y en Alwaysdata con Node.js 24.
- 28 pruebas de integración de pagos aprobadas contra MySQL local.
- 28 pruebas de pagos aprobaron en Aiven durante la primera corrección; la regresión HTTP ampliada del webhook se repitió contra Aiven después del ajuste final de conectividad y pasó.
- Instalación de producción con cero vulnerabilidades reportadas por `npm audit --omit=dev`.
- Cuenta ficticia desconectada y desactivada. Horario de prueba desactivado mediante procedimientos almacenados, conservando el historial de la operación sandbox.
- No se alteraron cuentas personales, precios ni cursos publicados. El catálogo conserva sus tres cursos y el horario de prueba deja de ofrecer nuevos lugares.

Evidencias locales, excluidas de Git: `.local/previews/openpay-public-paid.jpg`, `.local/previews/openpay-public-receipt.jpg` y `.local/verification/openpay-public-result.json`. El contexto ficticio se conserva sin contraseña; las claves del proveedor y del webhook no forman parte de estos resultados.

La revisión activa del API es `389ae898e675`; el usuario reinició el sitio después de instalarla. Las revisiones previas permanecen como respaldo. Se omitió una nueva compilación de Netlify porque los cambios afectan exclusivamente al API.

Referencias: [API oficial de Openpay](https://documents.openpay.mx/docs/api/index.html) y [cliente oficial Node.js](https://github.com/open-pay/openpay-node).
