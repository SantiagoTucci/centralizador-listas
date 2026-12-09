import { useEffect, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, Search } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { apiService } from '../services/api';
import type { PriceListSummary, ProductPriceRow } from '../types';
import { formatDateTime, formatPrice, formatPriceDate } from '../utils/formatters';

type SortField = 'row' | 'name' | 'price' | 'date';
type SortDirection = 'asc' | 'desc';
const PAGE_SIZE = 200;

export function ListDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [list, setList] = useState<PriceListSummary | null>(null);
  const [items, setItems] = useState<ProductPriceRow[]>([]);
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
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
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          sortBy,
          sortDir,
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
        });
        if (active) {
          setList(res.list);
          setItems(res.items);
          setTotalCount(res.totalCount);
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
  }, [id, search, dateFrom, dateTo, sortBy, sortDir, page]);

  const toggleSort = (field: 'name' | 'price' | 'date') => {
    setPage(0);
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

  const renderSortIcon = (field: 'name' | 'price' | 'date') => {
    if (sortBy !== field) return <ArrowUpDown className="h-3.5 w-3.5 text-blue-200" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-white" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-white" />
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
                <span className="rounded-md bg-blue-950 px-2.5 py-0.5 text-xs font-semibold text-white">
                  {list.supplierName}
                </span>
                <h1 className="text-2xl font-semibold tracking-tight text-blue-950">
                  {list.name}
                </h1>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Última actualización: {formatDateTime(list.importedAt)} · Mostrando{' '}
                {totalCount === 0 ? 0 : page * PAGE_SIZE + 1}–
                {(page * PAGE_SIZE + items.length).toLocaleString('es-AR')} de{' '}
                {totalCount.toLocaleString('es-AR')} productos
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(0);
                  }}
                  placeholder="Buscar producto por nombre o código..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-10 pr-4 text-sm text-slate-900 shadow-sm outline-none transition focus:border-blue-800 focus:ring-2 focus:ring-blue-950/10"
                />
              </div>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
                Desde
                <input
                  aria-label="Filtrar desde la fecha"
                  type="date"
                  value={dateFrom}
                  onChange={(event) => {
                    setDateFrom(event.target.value);
                    setPage(0);
                  }}
                  className="min-w-0 bg-transparent text-xs text-slate-800 outline-none"
                />
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
                Hasta
                <input
                  aria-label="Filtrar hasta la fecha"
                  type="date"
                  value={dateTo}
                  onChange={(event) => {
                    setDateTo(event.target.value);
                    setPage(0);
                  }}
                  className="min-w-0 bg-transparent text-xs text-slate-800 outline-none"
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-blue-100 bg-blue-950 text-xs font-semibold uppercase tracking-wider text-blue-100">
                <th className="w-40 px-5 py-3.5">Código</th>
                <th className="px-5 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('name')}
                    className="inline-flex items-center gap-1.5 uppercase tracking-wider hover:text-white"
                  >
                    Producto / Descripción
                    {renderSortIcon('name')}
                  </button>
                </th>
                <th className="w-44 px-5 py-3.5 text-right">Precio normal</th>
                <th className="w-48 px-5 py-3.5 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('price')}
                    className="ml-auto inline-flex items-center gap-1.5 uppercase tracking-wider hover:text-white"
                  >
                    Precio final
                    {renderSortIcon('price')}
                  </button>
                </th>
                <th className="w-44 px-5 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('date')}
                    className="inline-flex items-center gap-1.5 uppercase tracking-wider hover:text-white"
                  >
                    Fecha del precio
                    {renderSortIcon('date')}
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
                    <td className="px-5 py-3.5">
                      <div className="ml-auto h-4 w-24 animate-pulse rounded bg-slate-100" />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="h-4 w-24 animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-sm text-slate-500">
                    {search.trim() || dateFrom || dateTo
                    ? 'No hay productos que coincidan con la búsqueda o el rango de fechas.'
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
                    <td className="whitespace-nowrap px-5 py-3 text-right tabular-nums text-slate-700">
                      {item.normalPrice === null
                        ? '—'
                        : formatPrice(item.normalPrice, item.currency)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right font-semibold tabular-nums text-orange-700">
                      {formatPrice(item.price, item.currency)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-slate-600">
                      {formatPriceDate(item.priceDate)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {totalCount > PAGE_SIZE && (
          <div className="mt-4 flex items-center justify-between gap-3 text-sm text-slate-600">
            <span>
              Página {page + 1} de {Math.ceil(totalCount / PAGE_SIZE)}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPage((current) => Math.max(0, current - 1))}
                disabled={page === 0}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-blue-950 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Anterior
              </button>
              <button
                type="button"
                onClick={() => setPage((current) => current + 1)}
                disabled={(page + 1) * PAGE_SIZE >= totalCount}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-blue-950 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
