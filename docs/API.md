# Documentación de API REST — Ferresur

Todas las respuestas siguen un contrato JSON consistente:
- **Éxito:** `{ "ok": true, "data": ... }`
- **Error:** `{ "ok": false, "error": { "message": "Descripción clara", "details": ... } }`

## Autenticación y Permisos
- **Consulta pública (`GET`):** No requiere autenticación en esta primera versión (MVP).
- **Operaciones administrativas (`POST`, `DELETE`):** Requieren enviar el encabezado `X-Admin-Token: <ADMIN_TOKEN>` o `Authorization: Bearer <ADMIN_TOKEN>`.

---

## Endpoints

### 1. Salud y Verificación Administrativa
- **`GET /api/health`** — Verifica disponibilidad del Worker.
- **`POST /api/auth/verify`** — Valida si el `X-Admin-Token` enviado coincide con `ADMIN_TOKEN`.

### 2. Proveedores
- **`GET /api/suppliers`** — Lista todos los proveedores registrados ordenados alfabéticamente.
- **`POST /api/suppliers`** *(Protegido)*
  - Body JSON: `{ "name": "Proveedor A", "defaultParserId": "auto-configurable" }`

### 3. Listas de Precios
- **`GET /api/lists?q=<búsqueda>`** — Devuelve metadatos livianos de las listas (proveedor, cantidad de productos, última fecha de precio y estado); no incluye filas de productos.
- **`GET /api/lists/catalog`** — Devuelve el catálogo público liviano con proveedor, nombre, cantidad de productos y fecha de importación (`importedAt`).
- **`GET /api/lists/parsers`** — Lista los parsers modulares disponibles en el registro central.
- **`GET /api/lists/:id`** — Obtiene los metadatos completos de una lista.
- **`GET /api/lists/:id/products?q=<texto>&dateFrom=AAAA-MM-DD&dateTo=AAAA-MM-DD&sortBy=name|price|date|row&sortDir=asc|desc&limit=200&offset=0`** — Devuelve una página de hasta 500 productos vigentes (por defecto 200), solo con las columnas necesarias, más `totalCount` para paginar.
- **`POST /api/lists/gdrive/fetch`** *(Protegido)* — Obtiene y valida de forma segura un Excel compartido desde Google Drive o Google Sheets sin exponer credenciales en el navegador ni sufrir bloqueos CORS.
- **`POST /api/lists`** *(Protegido)* — Crea los metadatos de una lista; también acepta productos ya validados. El frontend procesa el Excel localmente y utiliza los endpoints de lote para no enviar cuerpos JSON grandes.
- **`POST /api/lists/upload`** *(Protegido)* — Subida `multipart/form-data` directa (`file`, `supplierId`, `name`, `parserId`, `parserConfig`, `dryRun`), con respaldo opcional en Cloudflare R2.
- **`POST /api/lists/:id/import/start`** *(Protegido)* — Inicia una importación temporal; los productos vigentes siguen disponibles hasta completar el reemplazo.
- **`POST /api/lists/:id/import/batch`** *(Protegido)* — Agrega hasta 100 productos validados por solicitud. Cada lote se escribe en transacciones D1 pequeñas.
- **`POST /api/lists/:id/import/complete`** *(Protegido)* — Verifica la cantidad de productos y activa el nuevo conjunto en una operación atómica.
- **`POST /api/lists/:id/import/fail`** *(Protegido)* — Descarta los datos temporales de una importación fallida y conserva la versión activa.
- **`POST /api/lists/:id/import`** *(Protegido)* — Compatibilidad para reimportar productos JSON completos o volver a sincronizar Google Drive.
- **`DELETE /api/lists/:id`** *(Protegido)* — Elimina la lista, sus productos/precios en D1 y su respaldo en R2.

### 4. Productos
- **`GET /api/products?q=<texto>&dateFrom=AAAA-MM-DD&dateTo=AAAA-MM-DD&limit=100&offset=0&sortDir=asc|desc`** — Consulta paginada de productos de todas las listas por fecha del precio. Busca por nombre, código, lista o proveedor con FTS5, tolera tildes/medidas, orden libre de palabras, prefijos y sinónimos; `limit` tiene máximo 1.000 y la respuesta incluye `{ items, hasMore, totalCount }`, calculados en una sola consulta. Cada producto incluye precio normal, precio final (`price`), `priceDate`, `listName` y `supplierName`.

#### Búsqueda de productos

La búsqueda normaliza mayúsculas, tildes y signos de medida. Por ejemplo, `pvc 110 codo` encuentra `Codo 90° PVC 110mm`, y `torn` coincide por prefijo con `tornillos`. Cada palabra debe aparecer, pero puede coincidir con cualquiera de sus sinónimos: `canilla` también busca `grifo` y `llave`; `tarugo` busca `taco` y `fischer`; `media` equivale a `1/2`.

Para sumar equivalencias, editar un grupo en `apps/api/src/search/synonyms.ts`. Los cambios no requieren migración; FTS5 se mantiene sincronizado automáticamente con los productos, los nombres de listas y los proveedores mediante triggers de D1.
- **`GET /api/products/:id`** — Detalle individual de un producto con su precio y moneda.

Los ítems incluyen `normalPrice` (puede ser `null` si una celda explícita no se pudo calcular), `price` como precio final redondeado a dos decimales y `priceDate` en formato ISO `AAAA-MM-DD`. Si no hay fecha en la fila, se asigna la fecha de importación.
