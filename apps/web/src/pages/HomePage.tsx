import { useEffect, useState } from 'react';
import { ArrowRight, FileSpreadsheet, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiService } from '../services/api';
import type { GlobalProductPriceRow } from '../types';
import { formatPrice } from '../utils/formatters';

export function HomePage() {
  const [products, setProducts] = useState<GlobalProductPriceRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        setLoading(true);
        setError(null);
        const data = await apiService.getGlobalProducts(search, controller.signal);
        if (active) setProducts(data);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'No se pudieron cargar los productos.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 180);

    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [search]);

  const hasSearch = Boolean(search.trim());

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Productos y precios disponibles
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Consultá los artículos vigentes de todas las listas cargadas.
            {!loading && ` ${products.length.toLocaleString('es-AR')} productos.`}
          </p>
        </div>

        <div className="relative w-full sm:w-96">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por producto, código o lista..."
            aria-label="Buscar productos por nombre, código o lista"
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 shadow-sm outline-none transition focus:border-slate-400 focus:ring-2 focus:ring-slate-900/10"
          />
        </div>
      </div>

      {error && (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="space-y-4 p-5">
            {[1, 2, 3, 4, 5].map((row) => (
              <div key={row} className="flex items-center gap-4">
                <div className="h-4 w-20 animate-pulse rounded bg-slate-100" />
                <div className="h-4 flex-1 animate-pulse rounded bg-slate-100" />
                <div className="h-4 w-28 animate-pulse rounded bg-slate-100" />
              </div>
            ))}
          </div>
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <FileSpreadsheet className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            {hasSearch
              ? 'No se encontraron productos'
              : 'Todavía no hay productos cargados'}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            {hasSearch
              ? 'Probá con otro nombre, código o lista.'
              : 'Ingresá a Administración para importar tu primera lista de precios.'}
          </p>
          {!hasSearch && (
            <Link
              to="/admin"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-slate-800"
            >
              Ir a Administración
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="w-40 px-5 py-3.5">Código</th>
                  <th className="px-5 py-3.5">Producto / Descripción</th>
                  <th className="min-w-48 px-5 py-3.5">Lista</th>
                  <th className="w-48 px-5 py-3.5 text-right">Precio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((product) => (
                  <tr key={product.id} className="transition hover:bg-slate-50/80">
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs text-slate-600">
                      {product.code || '—'}
                    </td>
                    <td className="min-w-56 px-5 py-3.5 font-medium text-slate-900">
                      {product.name}
                    </td>
                    <td className="px-5 py-3.5">
                      <Link
                        to={`/lists/${encodeURIComponent(product.listId)}`}
                        className="inline-flex max-w-full items-center rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-200 hover:text-slate-950"
                        title={`Ver lista ${product.listName} de ${product.supplierName}`}
                      >
                        <span className="truncate">{product.listName}</span>
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right font-semibold tabular-nums text-slate-900">
                      {formatPrice(product.price, product.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </main>
  );
}
