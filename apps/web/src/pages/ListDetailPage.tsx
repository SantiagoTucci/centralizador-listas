import { useEffect, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, Search } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { apiService } from '../services/api';
import type { PriceListSummary, ProductPriceRow } from '../types';
import { formatDateTime, formatPrice } from '../utils/formatters';

type SortField = 'row' | 'name' | 'price';
type SortDirection = 'asc' | 'desc';

export function ListDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [list, setList] = useState<PriceListSummary | null>(null);
  const [items, setItems] = useState<ProductPriceRow[]>([]);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortField>('row');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;

    const timer = setTimeout(async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await apiService.getListWithProducts(id, {
          search,
          sortBy,
          sortDir,
        });
        if (active) {
          setList(res.list);
          setItems(res.items);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'No se pudo cargar la lista de precios.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, search, sortBy, sortDir]);

  const toggleSort = (field: 'name' | 'price') => {
    if (sortBy !== field) {
      setSortBy(field);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortBy('row');
      setSortDir('asc');
    }
  };

  const renderSortIcon = (field: 'name' | 'price') => {
    if (sortBy !== field) return <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-slate-900" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-slate-900" />
    );
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 transition hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a todas las listas
        </Link>

        {list && (
          <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
                  {list.supplierName}
                </span>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                  {list.name}
                </h1>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Última actualización: {formatDateTime(list.importedAt)} · Mostrando {items.length.toLocaleString('es-AR')} de{' '}
                {list.itemCount.toLocaleString('es-AR')} productos
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative w-full sm:w-80">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar producto por nombre o código..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-10 pr-4 text-sm text-slate-900 shadow-sm outline-none transition focus:border-slate-400 focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <th className="w-40 px-5 py-3.5">Código</th>
                <th className="px-5 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('name')}
                    className="inline-flex items-center gap-1.5 uppercase tracking-wider hover:text-slate-900"
                  >
                    Producto / Descripción
                    {renderSortIcon('name')}
                  </button>
                </th>
                <th className="w-48 px-5 py-3.5 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('price')}
                    className="ml-auto inline-flex items-center gap-1.5 uppercase tracking-wider hover:text-slate-900"
                  >
                    Precio
                    {renderSortIcon('price')}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 8 }).map((_, idx) => (
                  <tr key={idx}>
                    <td className="px-5 py-3.5">
                      <div className="h-4 w-20 animate-pulse rounded bg-slate-100" />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="h-4 w-72 animate-pulse rounded bg-slate-100" />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="ml-auto h-4 w-24 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-5 py-12 text-center text-sm text-slate-500">
                    {search.trim()
                      ? 'No hay productos que coincidan con la búsqueda en esta lista.'
                      : 'Esta lista no contiene productos cargados.'}
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="transition hover:bg-slate-50/80">
                    <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-slate-600">
                      {item.code || '—'}
                    </td>
                    <td className="px-5 py-3 font-medium text-slate-900">{item.name}</td>
                    <td className="whitespace-nowrap px-5 py-3 text-right font-semibold tabular-nums text-slate-900">
                      {formatPrice(item.price, item.currency)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
