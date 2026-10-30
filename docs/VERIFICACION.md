# Verificación de la primera entrega

Fecha: 30 de octubre de 2026.

| Comprobación                     | Resultado                                                                                                |
| -------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `npm test`                       | 22 pruebas aprobadas                                                                                     |
| `npm run build`                  | Compilación correcta; advertencias no bloqueantes de las directivas de React Router al empaquetar la SPA |
| `npm audit --audit-level=high`   | 0 vulnerabilidades conocidas reportadas                                                                  |
| Inicio de Moleculer              | Correcto, en 127.0.0.1:3400                                                                              |
| Respuesta del frontend           | HTTP 200 en 127.0.0.1:5173                                                                               |
| Navegación de escritorio y móvil | Inicio, catálogo, login, registro y recuperación revisados                                               |
| Panel sin sesión                 | Redirige al login                                                                                        |
| Generación de correo local       | Verificada sin SMTP ni destinatarios reales                                                              |
| `.env` y buzón fuera de Git      | Comprobado mediante git check-ignore                                                                     |
| `npm run db:check`               | Sin conexión: ECONNREFUSED en 127.0.0.1:3306                                                             |
| `npm run test:integration`       | No pudo iniciar sus comprobaciones porque MySQL no respondió                                             |

Las pruebas aprobadas verifican validaciones, llamadas parametrizadas, restricciones del repositorio y controles HTTP. **Todavía no acreditan la ejecución de los procedimientos ni las pruebas de inyección contra un servidor MySQL real.**

Para completar esa verificación hay que iniciar MySQL, configurar las credenciales locales, aplicar las migraciones y ejecutar la integración. También falta verificar el recorrido de registro, sesión, recuperación, administración y persistencia con datos reales.

El proyecto no tiene aún integración de cobros ni inscripciones. Las siguientes etapas están descritas en ROADMAP.md.
