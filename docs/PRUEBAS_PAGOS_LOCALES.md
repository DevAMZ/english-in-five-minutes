# Pruebas locales de Paynet y SPEI

## Alcance

Estas pruebas ejecutan el API Moleculer real, el cliente HTTP de Openpay y los procedimientos almacenados contra MySQL local. Un servidor HTTP en `127.0.0.1` representa al proveedor. Su contrato reproduce las respuestas de referencia Paynet/SPEI documentadas en la integración; no representa una transferencia bancaria ni un depósito real.

El cliente de Openpay conserva su implementación. Solo el adaptador de pruebas redirige sus solicitudes al servidor local, usando credenciales ficticias. El simulador registra las operaciones de creación y consulta para comprobar que no se repita un cargo. Los registros no incluyen contraseñas, cookies, PAN ni CVV.

El ejecutor fija el archivo `apps/api/.env`, exige MySQL en loopback y rechaza una configuración de base remota antes de iniciar las pruebas. Su precarga HTTP solo permite destinos locales y rechaza redirecciones. No usa Aiven, Netlify, Openpay externo ni Gmail real.

## Cómo ejecutarlas

Necesitas MySQL iniciado y las credenciales administrativas locales ya configuradas en `apps/api/.env`. No las pegues en la terminal ni en el chat. Las pruebas crean cuentas y bases independientes `eifm_test_<identificador>` y las eliminan al terminar; no usan la cuenta personal ni cargan semillas en la base de la aplicación.

En PowerShell:

```powershell
cd C:\Users\alexb\Documents\MyPersonalProject
npm run test:payments:local
```

Para ejecutar también la regresión de autenticación, Google simulado, reservas, contenido y progreso, manteniendo las mismas restricciones locales:

```powershell
npm run test:integration:local
```

Las pruebas unitarias se ejecutan con `npm test`. Ninguno de estos comandos publica ni sube código a GitHub. Los resultados de una sesión están documentados en [Verificación del proyecto](VERIFICACION.md).

El 6 de noviembre de 2026 pasaron las 54 pruebas de pagos, las 108 de la regresión completa y 90 unitarias. La comprobación posterior encontró cero bases y cero cuentas temporales de las suites restantes. Esta entrega permanece en una rama local, sin publicaciones ni solicitudes a Netlify.

## Escenarios añadidos para cada método

| Escenario                                                   | Resultado esperado                                                                     |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Referencia pendiente y webhook con cuerpo manipulado        | Se consulta al proveedor simulado; no hay inscripción ni acceso si sigue pendiente.    |
| Webhook sin autenticación válida                            | HTTP 401 sin consultar al proveedor ni modificar el pago.                              |
| Pago completado y veinte notificaciones concurrentes        | Una inscripción y un evento de confirmación; acceso al aula y progreso persistente.    |
| Pago tardío con cupo                                        | Confirmación; un evento pendiente atrasado no revierte el pago ni el acceso.           |
| Pago tardío con el cupo ocupado                             | Revisión sin desplazar al otro alumno ni conceder acceso.                              |
| Dos pagos tardíos para el último lugar                      | Exactamente una inscripción y un pago en revisión.                                     |
| Reserva cancelada, horario reprogramado o iniciado          | Revisión aun cuando existe cupo.                                                       |
| Otro importe, moneda o método en la respuesta del proveedor | No se concede acceso ni se confirma la inscripción.                                    |
| Conexión perdida tras crear la referencia                   | La búsqueda por orden recupera el resultado, sin repetir el POST.                      |
| Reinicio del broker con referencia pendiente                | La misma orden y referencia sobreviven; no se crea un segundo cargo.                   |
| Consulta al proveedor con HTTP 503 y cuerpo HTML            | Se conserva el intento pendiente; se confirma solo tras una consulta posterior válida. |

Las escrituras de la aplicación usan los procedimientos parametrizados existentes. Las consultas administrativas y la modificación del reloj de las reservas se limitan a las bases temporales de los tests.

## Qué queda fuera

Un resultado local aprobado verifica la aplicación frente al servidor simulado. No demuestra que un banco, una tienda u Openpay hayan recibido o liquidado un pago real, ni que el webhook público se entregue. Esa comprobación externa queda pendiente de una autorización específica; no se ha vuelto a publicar ni consultar el sitio de Netlify.
