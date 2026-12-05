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

## 5. Despliegue en Cloudflare (Producción)

1. **Autenticar Wrangler con tu cuenta de Cloudflare:**
   ```bash
   npx wrangler login
   ```

2. **Crear la base de datos D1 en Cloudflare:**
   ```bash
   npx wrangler d1 create ferresur-db
   ```
   Copiá el `database_id` que muestra la consola y reemplazalo en `apps/api/wrangler.toml`.

3. **(Opcional) Crear el bucket R2 para resguardar archivos Excel originales:**
   ```bash
   npx wrangler r2 bucket create ferresur-files
   ```
   *(Si no tenés R2 habilitado en tu cuenta de Cloudflare, simplemente comentá las 3 líneas de `[[r2_buckets]]` en `apps/api/wrangler.toml`; el sistema funciona íntegramente con D1).*

4. **Ejecutar las migraciones SQL en la base remota:**
   ```bash
   npm run db:migrate:remote
   ```

5. **Configurar el secreto `ADMIN_TOKEN` en producción:**
   ```bash
   cd apps/api
   npx wrangler secret put ADMIN_TOKEN
   cd ../..
   ```

6. **Desplegar el Backend (Cloudflare Workers):**
   ```bash
   npm run deploy:api
   ```
   Anotá la URL generada (ej. `https://ferresur-api.<tu-usuario>.workers.dev`).
   Si desplegás desde la raíz con `npx wrangler deploy`, también se publican los assets de `apps/web/dist`; el fallback SPA está definido en `wrangler.jsonc`, así que no agregues una regla catch-all en `_redirects`.

7. **Desplegar el Frontend (Cloudflare Pages):**
   Creá el archivo `apps/web/.env.production` indicando la URL de tu API:
   ```ini
   VITE_API_BASE_URL=https://ferresur-api.<tu-usuario>.workers.dev/api
   ```
   Ejecutá el build y publicación en Cloudflare Pages:
   ```bash
   npm run deploy:web
   ```
