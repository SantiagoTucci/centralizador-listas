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

## 5. Despliegue continuo en Cloudflare

El workflow `.github/workflows/deploy.yml` se ejecuta en cada push a `main` y también permite ejecución manual. Instala dependencias, corre tests, construye el monorepo, aplica migraciones D1 pendientes, despliega la API como Worker desde `apps/api/wrangler.toml` y publica `apps/web/dist` en Cloudflare Pages. El frontend no se despliega como Worker.

Antes del primer despliegue:

1. Creá un proyecto de Cloudflare Pages (Direct Upload) y configurá su rama de producción como `main`. El nombre debe coincidir con `CLOUDFLARE_PAGES_PROJECT_NAME` o ser `ferresur-web` (valor predeterminado del workflow).
2. En GitHub, agregá `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` en **Settings → Secrets and variables → Actions → Secrets**. El token requiere permisos de edición de Workers Scripts, D1 y Pages para la cuenta.
3. En **Variables**, configurá `VITE_API_BASE_URL` con `https://ferresur-api.privateweb.workers.dev/api`. Opcionalmente definí `CLOUDFLARE_PAGES_PROJECT_NAME` si el proyecto tiene otro nombre.
4. Conservá `ADMIN_TOKEN` como secret del Worker en Cloudflare; no lo agregues al workflow ni a GitHub.
5. Desactivá cualquier integración Git nativa del Worker que todavía despliegue desde este repositorio para evitar un deploy antiguo/duplicado. El workflow de Actions es el responsable del despliegue.

La D1 `ferresur-db` conserva su `database_id` en `apps/api/wrangler.toml`. No se configura ni requiere R2. `apps/web/.env.production` contiene además el endpoint público de API usado como valor de build por defecto.

Para validar localmente: `npm ci`, `npm run typecheck`, `npm test` y `npm run build`.
