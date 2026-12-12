import { useEffect, useState } from 'react';
import { ArrowRight, Loader2, PackageSearch } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiService } from '../services/api';
import type { PriceListCatalogItem } from '../types';
import { formatDateTime } from '../utils/formatters';
import { getListFreshness } from '../utils/listFreshness';

export function ListsPage() {
  const [lists, setLists] = useState<PriceListCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;

    const loadLists = async () => {
      try {
        setLoading(true);
        setError(null);
        const result = await apiService.getListCatalog();
        if (active) setLists(result);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'No se pudieron cargar las listas.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadLists();
    return () => {
      active = false;
    };
  }, [reloadKey]);

  return (
    <main className="w-full px-4 py-8 sm:px-6 lg:px-10 2xl:px-14">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-blue-950">
            Listas disponibles
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Explorá las listas cargadas y abrí sus productos y precios.
            {!loading && ` ${lists.length.toLocaleString('es-AR')} listas.`}
          </p>
        </div>
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-white px-4 py-2.5 text-sm font-medium text-blue-950 shadow-sm transition hover:bg-blue-50"
        >
          Ver todos los productos
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {error && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            className="rounded-lg border border-red-300 bg-white px-3 py-1.5 font-medium hover:bg-red-100"
          >
            Reintentar
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-14 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          Cargando listas...
        </div>
      ) : lists.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <PackageSearch className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            Todavía no hay listas cargadas
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Las listas disponibles aparecerán acá cuando se publiquen.
          </p>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {lists.map((list) => (
            <li key={list.id}>
              <Link
                to={`/lists/${encodeURIComponent(list.id)}`}
                aria-label={`Abrir ${list.name} de ${list.supplierName}, ${list.itemCount.toLocaleString('es-AR')} productos`}
                className="group flex h-full items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-200 hover:bg-blue-50/40"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold uppercase tracking-wide text-blue-800">
                    {list.supplierName}
                  </p>
                  <h2 className="mt-1 truncate text-base font-semibold text-blue-950">
                    {list.name}
                  </h2>
                  <p className="mt-2 text-sm text-slate-600">
                    {list.itemCount.toLocaleString('es-AR')} productos
                  </p>
                  <p
                    className={`mt-1 text-xs ${getListFreshness(list.importedAt).className}`}
                    title={getListFreshness(list.importedAt).label}
                  >
                    Actualizada: {formatDateTime(list.importedAt)}
                  </p>
                </div>
                <ArrowRight className="h-5 w-5 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-blue-800" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
