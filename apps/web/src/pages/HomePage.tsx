import { useEffect, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, FileSpreadsheet, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiService } from '../services/api';
import type { GlobalProductPriceRow } from '../types';
import { formatPrice, formatPriceDate } from '../utils/formatters';

const PAGE_SIZE = 100;

export function HomePage() {
  const [products, setProducts] = useState<GlobalProductPriceRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        setLoading(true);
        setError(null);
        const result = await apiService.getGlobalProducts(search, {
          sortDir,
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
        });
        if (active) {
          setProducts(result.items);
          setTotalCount(result.totalCount);
          if (page > 0 && page * PAGE_SIZE >= result.totalCount) {
            setPage(Math.max(0, Math.ceil(result.totalCount / PAGE_SIZE) - 1));
          }
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'No se pudieron cargar los productos.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, sortDir, page]);

  const hasSearch = Boolean(search.trim());
  const hasFilters = hasSearch;

  return (
    <main className="w-full px-4 py-8 sm:px-6 lg:px-10 2xl:px-14">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-blue-950">
            Productos y precios disponibles
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Consultá los artículos vigentes de todas las listas cargadas.
            {!loading && ` ${totalCount.toLocaleString('es-AR')} productos.`}
          </p>
        </div>

        <div className="flex w-full gap-2 sm:w-auto">
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(0);
              }}
              placeholder="Buscar producto, código o lista..."
              aria-label="Buscar productos por nombre, código o lista"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 shadow-sm outline-none transition focus:border-blue-800 focus:ring-2 focus:ring-blue-950/10"
            />
          </div>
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
            {hasFilters
              ? 'No se encontraron productos'
              : 'Todavía no hay productos cargados'}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            {hasSearch
              ? 'Probá con otro nombre, código o lista.'
              : 'Ingresá a Administración para importar tu primera lista de precios.'}
          </p>
          {!hasFilters && (
            <Link
              to="/admin"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-950 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-blue-900"
            >
              Ir a Administración
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] table-fixed border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-blue-100 bg-blue-950 text-xs font-semibold uppercase tracking-wider text-blue-100">
                  <th className="w-[11%] px-2 py-3.5">Código</th>
                  <th className="w-[30%] px-2 py-3.5">Producto / Descripción</th>
                  <th className="w-[15%] px-2 py-3.5">Lista</th>
                  <th className="w-[15%] px-2 py-3.5 text-right">Precio normal</th>
                  <th className="w-[15%] px-2 py-3.5 text-right">Precio final</th>
                  <th className="w-[14%] px-2 py-3.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSortDir((direction) => direction === 'asc' ? 'desc' : 'asc');
                        setPage(0);
                      }}
                      className="ml-auto inline-flex items-center gap-1.5 hover:text-white"
                    >
                      Fecha del precio
                      {sortDir === 'asc' ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((product) => (
                  <tr key={product.id} className="transition hover:bg-slate-50/80">
                    <td className="px-2 py-3.5 font-mono text-xs text-slate-600">
                      <span className="block truncate" title={product.code || undefined}>
                        {product.code || '—'}
                      </span>
                    </td>
                    <td className="px-2 py-3.5 font-medium text-slate-900">
                      <span className="block truncate" title={product.name}>
                        {product.name}
                      </span>
                    </td>
                    <td className="px-2 py-3.5">
                      <Link
                        to={`/lists/${encodeURIComponent(product.listId)}`}
                        className="inline-flex max-w-full min-w-0 items-center rounded-md bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-900 transition hover:bg-blue-100"
                        title={`Ver lista ${product.listName} de ${product.supplierName}`}
                      >
                        <span className="truncate">{product.listName}</span>
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-2 py-3.5 text-right text-xs tabular-nums text-slate-700">
                      {product.normalPrice === null
                        ? '—'
                        : formatPrice(product.normalPrice, product.currency)}
                    </td>
                    <td className="whitespace-nowrap px-2 py-3.5 text-right text-xs font-semibold tabular-nums text-orange-700">
                      {formatPrice(product.price, product.currency)}
                    </td>
                    <td className="whitespace-nowrap px-2 py-3.5 text-xs text-slate-600">
                      {formatPriceDate(product.priceDate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalCount > PAGE_SIZE && (
            <div className="flex items-center justify-between gap-3 border-t border-blue-100 px-5 py-3 text-sm text-slate-600">
              <span>
                Mostrando {page * PAGE_SIZE + 1}–
                {(page * PAGE_SIZE + products.length).toLocaleString('es-AR')} de{' '}
                {totalCount.toLocaleString('es-AR')} productos · Página {page + 1} de{' '}
                {Math.ceil(totalCount / PAGE_SIZE)}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPage((current) => Math.max(0, current - 1))}
                  disabled={page === 0 || loading}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-blue-950 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  onClick={() => setPage((current) => current + 1)}
                  disabled={(page + 1) * PAGE_SIZE >= totalCount || loading}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-blue-950 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Siguiente
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
