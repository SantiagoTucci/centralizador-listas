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
- **`GET /api/lists?q=<búsqueda>`** — Devuelve todas las listas disponibles junto al nombre del proveedor, cantidad de productos, estado y fecha de última actualización.
- **`GET /api/lists/parsers`** — Lista los parsers modulares disponibles en el registro central.
- **`GET /api/lists/:id`** — Obtiene los metadatos completos de una lista.
- **`GET /api/lists/:id/products?q=<texto>&sortBy=name|price|row&sortDir=asc|desc`** — Devuelve los metadatos de la lista y todos sus productos/precios con búsqueda y ordenamiento.
- **`POST /api/lists/gdrive/fetch`** *(Protegido)* — Obtiene y valida de forma segura un Excel compartido desde Google Drive o Google Sheets sin exponer credenciales en el navegador ni sufrir bloqueos CORS.
- **`POST /api/lists`** *(Protegido)* — Crea una lista nueva (con productos validados en vista previa o descargando desde `driveUrl`) e inserta transaccionalmente en Cloudflare D1.
- **`POST /api/lists/upload`** *(Protegido)* — Subida `multipart/form-data` directa (`file`, `supplierId`, `name`, `parserId`, `parserConfig`, `dryRun`), con respaldo opcional en Cloudflare R2.
- **`POST /api/lists/:id/import`** *(Protegido)* — Re-importa una lista existente reemplazando atómicamente sus productos y precios vigentes sin duplicaciones ni impacto en otras listas.
- **`DELETE /api/lists/:id`** *(Protegido)* — Elimina la lista, sus productos/precios en D1 y su respaldo en R2.

### 4. Productos
- **`GET /api/products?q=<texto>&limit=500&offset=0`** — Consulta paginada de productos de todas las listas. Busca por nombre, código, lista o proveedor; el límite máximo por consulta es 1.000. Cada resultado incluye `listName` y `supplierName`.
- **`GET /api/products/:id`** — Detalle individual de un producto con su precio y moneda.
