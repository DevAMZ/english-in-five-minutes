# Diseño con Material UI

## Identidad visual

La paleta del PDF de referencia utiliza `#13C2E4`, `#37D1EB`, `#5CE1F2`, `#80F0F8` y `#A4FFFF`. Se combina con fondos blancos y azul muy claro, y texto oscuro para conservar la legibilidad. La portada, el acceso, el panel administrativo, el aula y el checkout comparten esta identidad; los logotipos de los medios de pago conservan sus colores oficiales.

El tema está en `apps/web/src/theme.jsx`. Los ajustes de composición están en `apps/web/src/styles/mui.css`; `responsive.css` añade los límites de paneles, encabezados y formularios para pantallas pequeñas. `global.css` conserva las estructuras existentes con los colores actualizados. El panel administrativo usa un menú temporal MUI en celular y una barra lateral permanente en escritorio.

Se utilizan Material UI y MUI X Date Pickers Community. No se añaden paquetes Pro ni Premium. Referencias oficiales: [Material UI](https://mui.com/material-ui/getting-started/), [Date Pickers](https://mui.com/x/react-date-pickers/quickstart/) y [zonas horarias](https://mui.com/x/react-date-pickers/timezone/).

## Componentes y formularios

- `components/ui.jsx` centraliza botones, enlaces de acción, campos de texto, selectores, casillas, radios, avisos, tablas, paginación y ventanas de diálogo. El progreso utiliza `LinearProgress`.
- `components/DateField.jsx` carga el calendario bajo demanda. Utiliza Luxon, textos en español y `America/Mexico_City`. La captura sigue enviando `yyyy-MM-dd'T'HH:mm`, sin convertir la hora dos veces. Mantiene la edición por teclado y todos los minutos.
- `Form` utiliza `noValidate` y Zod para presentar errores junto a los campos, anunciar un resumen y enfocar el primer control inválido. Reutiliza las restricciones existentes de obligatoriedad, longitudes, formato e importes; el API y MySQL conservan las comprobaciones de negocio.
- Los campos mantienen los nombres de `FormData`, los eventos sobre el input real y las referencias de los formularios. Se conserva el formato de tarjeta, el límite según la marca y el CVV de tres dígitos o cuatro para American Express. Número y CVV siguen tokenizándose mediante Openpay y no se envían al API de la academia.
- Las pantallas y el calendario se cargan bajo demanda para reducir el JavaScript inicial.

## Revisión local

```powershell
Set-Location 'C:\Users\alexb\Documents\MyPersonalProject'
npm install
npm run dev
```

Abre `http://127.0.0.1:5173`. Para verificar los cambios:

```powershell
npm run test:web
npm test
npm run test:payments:local
npm run build
```

Las pruebas de interfaz usan datos ficticios y adaptadores de Openpay simulados: no generan cargos ni envían correos. La suite de pagos exige MySQL local y prueba los procedimientos almacenados existentes con un proveedor HTTP simulado.

Esta etapa no requiere migraciones, cambios de `.env`, reiniciar Alwaysdata ni modificar Netlify. No se publican cambios ni se sube `main`; la publicación permanece bajo control del usuario.
