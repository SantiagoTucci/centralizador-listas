# Ferresur — Centralizador de Listas de Precios

Aplicación web minimalista y modular para centralizar listas de precios de proveedores recibidas en Excel (`.xlsx` / `.xls`) desde archivos locales o enlaces compartidos de Google Drive, desplegable en el nivel gratuito de **Cloudflare**.

## Requisitos Previos
- **Node.js 20+** y **npm**
- Cuenta gratuita en [Cloudflare](https://dash.cloudflare.com/) (solo para el deploy a producción)

---

## 1. Instalación Local

Extraé el archivo ZIP, abrí la carpeta `ferresur` en tu IDE (VS Code / Cursor / WebStorm) y ejecutá:

```bash
npm install
```

Creá el archivo de variables de entorno locales del backend copiando el ejemplo:

```bash
cp apps/api/.dev.vars.example apps/api/.dev.vars
```

*(Por defecto la clave administrativa local en `apps/api/.dev.vars` es `admin123`. Podés cambiarla por la que prefieras).*

---

## 2. Inicializar la Base de Datos Local (Cloudflare D1 SQLite)

Aplicá la migración inicial sobre el emulador local de D1 incluido en Wrangler:

```bash
npm run db:migrate:local
```

---

## 3. Ejecutar Localmente

Abrí dos terminales en la raíz del proyecto:

**Terminal 1 — Backend API (Cloudflare Workers en `http://127.0.0.1:8787`):**
```bash
npm run dev:api
```

**Terminal 2 — Frontend Web (Vite + React en `http://localhost:5173`):**
```bash
npm run dev:web
```

Abrí **`http://localhost:5173`** en tu navegador:
1. En **Administración** ingresá tu `ADMIN_TOKEN` (`admin123` en local).
2. Creá un proveedor y subí un archivo `.xlsx` / `.xls` (podés probar con el archivo de demostración incluido en `examples/lista-demo-formulas.xlsx`) o pegá un enlace compartido de Google Drive.
3. Revisá la **Vista Previa** con los precios calculados de las fórmulas y confirmá la publicación.
4. En **Listas disponibles** consultá, buscá y ordená productos y precios.

---

## 4. Ejecutar Tests y Verificación de Tipos

```bash
npm test
npm run typecheck
```

---

## 5. Despliegue continuo en Cloudflare Workers

El Worker unificado `ferresur-api` publica la API y los assets generados en `apps/web/dist`. La integración GitHub de Cloudflare está conectada a `main`; configurala con estos valores:

- **Root directory:** `/`
- **Build command:** `npm ci && npm run build`
- **Deploy command:** `npx wrangler deploy`

Cada push a `main` compila y despliega el Worker. `apps/web/.env.production` versiona el `VITE_API_BASE_URL` público de producción para incorporarlo durante el build. No se usa un despliegue Pages separado ni una regla catch-all `_redirects`; el fallback SPA está configurado en `wrangler.jsonc`.

La base D1 existente `ferresur-db` está enlazada por su `database_id` en `wrangler.jsonc` y `apps/api/wrangler.toml`. No se configura ni requiere R2.

Antes del primer despliegue, aplicá las migraciones remotas:

```bash
npx wrangler d1 migrations apply ferresur-db --remote
```

Configurá `ADMIN_TOKEN` como secret del Worker desde el dashboard o con Wrangler. El workflow manual `.github/workflows/deploy.yml` también permite ejecutar build, migraciones y despliegue desde GitHub Actions; requiere los secrets `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID`. Es manual para no duplicar los despliegues automáticos de la integración nativa.
