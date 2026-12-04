import { useEffect, useState } from 'react';
import { ArrowRight, Calendar, FileSpreadsheet, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiService } from '../services/api';
import type { PriceListSummary } from '../types';
import { formatDateTime } from '../utils/formatters';

export function HomePage() {
  const [lists, setLists] = useState<PriceListSummary[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        setLoading(true);
        setError(null);
        const data = await apiService.getLists(search);
        if (active) setLists(data);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'No se pudieron cargar las listas.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Listas de precios disponibles
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Seleccioná la lista de un proveedor para consultar todos sus productos y precios vigentes.
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por proveedor o lista..."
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
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-20 animate-pulse rounded-xl border border-slate-200 bg-white p-5"
            />
          ))}
        </div>
      ) : lists.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <FileSpreadsheet className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            {search.trim()
              ? 'No se encontraron listas con esa búsqueda'
              : 'Todavía no hay listas de precios cargadas'}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            {search.trim()
              ? 'Probá con otro nombre de proveedor o limpiá el buscador.'
              : 'Ingresá a la sección de Administración para importar tu primer Excel desde tu computadora o Google Drive.'}
          </p>
          {!search.trim() && (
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
          <ul className="divide-y divide-slate-200">
            {lists.map((list) => (
              <li key={list.id}>
                <Link
                  to={`/lists/${list.id}`}
                  className="group flex flex-col justify-between gap-4 px-5 py-4 transition hover:bg-slate-50 sm:flex-row sm:items-center sm:px-6"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
                        {list.supplierName}
                      </span>
                      <span className="text-slate-300">–</span>
                      <h2 className="truncate text-base font-semibold text-slate-900 group-hover:text-slate-950">
                        {list.name}
                      </h2>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        Actualizada: {formatDateTime(list.importedAt)}
                      </span>
                      <span>•</span>
                      <span>{list.itemCount.toLocaleString('es-AR')} productos</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 text-sm font-medium text-slate-700 group-hover:text-slate-950">
                    <span>Ver precios</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </main>
  );
}
