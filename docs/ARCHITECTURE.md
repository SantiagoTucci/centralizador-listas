# Arquitectura Técnica — Ferresur

## 1. Visión General y Estructura del Monorepo

Ferresur utiliza `npm workspaces` para mantener separación estricta de responsabilidades con tipado compartido de punta a punta:

```text
ferresur/
├── packages/
│   └── shared/                 # Tipos Zod, evaluador de fórmulas Excel, URLs de Drive y parsers
├── apps/
│   ├── api/                    # Cloudflare Worker (Hono REST API, Repositorios D1, Servicio R2 y Drive)
│   └── web/                    # SPA React + TypeScript + Vite + Tailwind CSS
├── database/
│   ├── schema.sql              # Esquema relacional SQLite para Cloudflare D1
│   └── migrations/             # Migraciones numeradas ejecutables con Wrangler
└── docs/
    ├── API.md
    └── ARCHITECTURE.md
```

## 2.Decisiones Clave de Arquitectura

### Procesamiento de Excel y Fórmulas (`@ferresur/shared`)
- Se eligió **SheetJS (`xlsx`)** en lugar de `ExcelJS` porque `ExcelJS` no soporta archivos `.xls` (Excel 97-2003) y depende de streams de Node.js que exceden fácilmente los **10 ms de CPU** del plan gratuito de Cloudflare Workers.
- `excelFormulaReader.ts` inspecciona cada celda de precio:
  1. Si la celda contiene una fórmula con resultado numérico almacenado por Excel (`cell.v`), extrae ese valor exacto.
  2. Si es una fórmula aritmética constante sin caché almacenado (ej. `=1000*1.21`), la calcula de forma segura (`1210`) sin usar `eval()`.
  3. Si referencia otras celdas sin resultado almacenado (`FORMULA_WITHOUT_CACHED_VALUE`) o contiene errores (`#REF!`, `#DIV/0!`, `#VALUE!`), emite un error `critical` que bloquea la publicación en la vista previa. Jamás muestra fórmulas como precio ni inventa ceros.

### Sistema Modular de Parsers por Proveedor
Cada proveedor puede usar `auto-configurable` (detección automática de fila de encabezado + mapeo manual desde la UI) o tener su propio parser dedicado:
1. Crear `packages/shared/src/parsers/<proveedor>.parser.ts` implementando `SupplierExcelParser`.
2. Registrarlo en `REGISTERED_PARSERS` dentro de `packages/shared/src/parsers/index.ts`.
No requiere modificar la base de datos, la API ni el frontend.

### Transacciones Atómicas en Cloudflare D1
Cloudflare D1 impone un máximo de **100 parámetros SQL por sentencia** y **50 subrequests por invocación**. `ListsRepository.replaceListItemsAtomically()` agrupa `DELETE` + `INSERT` multivalor en bloques de 18 productos (90 parámetros) y 12 precios (84 parámetros) dentro de un único `db.batch([...])` atómico.

## 3. Límites del Plan Gratuito de Cloudflare
- **Workers Free:** 100.000 requests/día, 10 ms CPU por request ($0 USD).
- **D1 Free:** 500 MB por base de datos (5 GB total), 5M lecturas/día, 100k escrituras/día ($0 USD).
- **Pages Free:** Hosting estático ilimitado para el frontend ($0 USD).
- **R2 Free:** 10 GB/mes gratis. Si no deseás activar R2 en tu cuenta, comentá `[[r2_buckets]]` en `apps/api/wrangler.toml`; el respaldo en R2 es opcional y no bloquea la operatoria sobre D1.
