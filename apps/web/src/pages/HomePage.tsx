import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { MAX_PRODUCT_PAGE_SIZE } from '@ferresur/shared';
import { ArrowRight, FileSpreadsheet, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { QuickCartPanel } from '../components/QuickCartPanel';
import { useQuickCart } from '../hooks/useQuickCart';
import { apiService } from '../services/api';
import type { GlobalProductPriceRow } from '../types';
import { formatPrice } from '../utils/formatters';
import { getHighlightedSegments } from '../utils/highlightSearch';

const PAGE_SIZE = MAX_PRODUCT_PAGE_SIZE;

export function HomePage() {
  const [products, setProducts] = useState<GlobalProductPriceRow[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [search, setSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [totalProducts, setTotalProducts] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [addedProductId, setAddedProductId] = useState<string | null>(null);
  const cart = useQuickCart();

  useEffect(() => {
    debounceTimer.current = setTimeout(() => {
      debounceTimer.current = null;
      setPage(0);
      setSubmittedSearch(search.trim());
    }, 400);

    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, [search]);

  useEffect(
    () => () => {
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    },
    []
  );

  useEffect(() => {
    let active = true;
    const loadProducts = async () => {
      try {
        setLoading(true);
        setError(null);
        const result = await apiService.getGlobalProducts(submittedSearch, {
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
        });
        if (active) {
          setProducts(result.items);
          setHasMore(result.hasMore);
          setTotalProducts(result.totalCount);
          if (page > 0 && result.items.length === 0) {
            setPage((current) => Math.max(0, current - 1));
          }
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'No se pudieron cargar los productos.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadProducts();

    return () => {
      active = false;
    };
  }, [submittedSearch, page]);

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    setPage(0);
    setSubmittedSearch(search.trim());
  };

  const hasSearch = Boolean(submittedSearch);
  const hasFilters = hasSearch;
  const addToCart = (product: GlobalProductPriceRow) => {
    cart.addItem({
      id: product.productId,
      code: product.code,
      name: product.name,
      price: product.price,
      currency: product.currency,
    });
    setAddedProductId(product.id);
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    feedbackTimer.current = setTimeout(() => setAddedProductId(null), 900);
  };

  return (
    <main
      className={`w-full py-5 ${
        cart.items.length > 0
          ? 'px-2 sm:px-4 lg:px-4 2xl:px-6'
          : 'px-4 sm:px-6 lg:px-10 2xl:px-14'
      }`}
    >
      {cart.storageError && (
        <p role="status" className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {cart.storageError}
        </p>
      )}
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-blue-950">
            Productos y precios disponibles
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {loading
              ? 'Cargando productos...'
              : `${totalProducts.toLocaleString('es-AR')} productos${hasSearch ? ' encontrados' : ' disponibles'}`}
          </p>
        </div>

        <form onSubmit={submitSearch} className="flex w-full gap-2 sm:w-auto">
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
              }}
              placeholder="Buscar producto, código o lista..."
              aria-label="Buscar productos por nombre, código o lista"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 shadow-sm outline-none transition focus:border-blue-800 focus:ring-2 focus:ring-blue-950/10"
            />
          </div>
          <button
            type="submit"
            aria-label="Buscar productos"
            className="inline-flex shrink-0 items-center justify-center rounded-xl bg-blue-950 px-3 text-white shadow-sm transition hover:bg-blue-900 focus:outline-none focus:ring-2 focus:ring-blue-950/20"
          >
            <Search className="h-4 w-4" />
          </button>
        </form>
      </div>

      {error && (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      <div
        className={
          cart.items.length > 0
            ? 'flex flex-col items-stretch gap-3 lg:flex-row lg:items-start'
            : ''
        }
      >
        <div className={cart.items.length > 0 ? 'min-w-0 flex-1' : ''}>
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
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-8 py-14 text-center">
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
                <table className="w-full min-w-[780px] table-fixed border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-blue-100 bg-blue-950 text-xs font-semibold uppercase tracking-wider text-blue-100">
                      <th className="w-[11%] px-2 py-3.5">Código</th>
                      <th
                        className={`${
                          cart.items.length > 0 ? 'w-[42%]' : 'w-[32%]'
                        } px-2 py-3.5`}
                      >
                        Producto / Descripción
                      </th>
                      <th
                        className={`${
                          cart.items.length > 0 ? 'w-[10%]' : 'w-[16%]'
                        } px-2 py-3.5`}
                      >
                        Lista
                      </th>
                      <th className="w-[100px] px-2 py-3.5 text-right">Costo</th>
                      <th className="w-[120px] bg-emerald-900 px-2 py-3.5 text-right text-emerald-50">
                        Precio final
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {products.map((product) => (
                      <tr
                        key={product.id}
                        tabIndex={0}
                        aria-label={`Sumar ${product.name} a la cuenta`}
                        onClick={() => addToCart(product)}
                        onKeyDown={(event) => {
                          if (event.target !== event.currentTarget) return;
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            addToCart(product);
                          }
                        }}
                        className={`cursor-pointer transition-colors hover:bg-orange-50/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange-400 ${
                          addedProductId === product.id ? 'bg-emerald-50' : ''
                        }`}
                      >
                        <td className="px-2 py-3.5 font-mono text-xs text-slate-600">
                          <span className="block truncate" title={product.code || undefined}>
                            {product.code
                              ? getHighlightedSegments(product.code, submittedSearch).map(
                                  (segment, index) =>
                                    segment.highlighted ? (
                                      <mark
                                        key={index}
                                        className="rounded-sm bg-amber-100 font-semibold text-slate-950"
                                      >
                                        {segment.text}
                                      </mark>
                                    ) : (
                                      <span key={index}>{segment.text}</span>
                                    )
                                )
                              : '—'}
                          </span>
                        </td>
                        <td className="px-2 py-3.5 font-medium text-slate-900">
                          <span className="relative block truncate pr-12" title={product.name}>
                            {getHighlightedSegments(product.name, submittedSearch).map(
                              (segment, index) =>
                                segment.highlighted ? (
                                  <mark
                                    key={index}
                                    className="rounded-sm bg-amber-100 font-semibold text-slate-950"
                                  >
                                    {segment.text}
                                  </mark>
                                ) : (
                                  <span key={index}>{segment.text}</span>
                                )
                            )}
                            {addedProductId === product.id && (
                              <span
                                role="status"
                                aria-live="polite"
                                className="absolute right-0 top-1/2 -translate-y-1/2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800 shadow-sm"
                              >
                                +1
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="px-2 py-3.5">
                          <span
                            className="block truncate text-xs font-medium text-blue-900"
                            title={product.listName}
                          >
                            {product.listName}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2 py-3.5 text-right text-xs font-normal tabular-nums text-slate-500">
                          {product.normalPrice === null
                            ? '—'
                            : formatPrice(product.normalPrice, product.currency)}
                        </td>
                        <td className="whitespace-nowrap bg-emerald-50/80 px-2 py-3.5 text-right text-base font-bold tabular-nums text-emerald-700">
                          {formatPrice(product.price, product.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {(page > 0 || hasMore) && (
                <div className="flex items-center justify-between gap-3 border-t border-blue-100 px-5 py-3 text-sm text-slate-600">
                  <span>
                    Mostrando {page * PAGE_SIZE + 1}–
                    {(page * PAGE_SIZE + products.length).toLocaleString('es-AR')} productos ·
                    Página {page + 1}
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
                      disabled={!hasMore || loading}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-blue-950 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Siguiente
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        {cart.items.length > 0 && (
          <QuickCartPanel
            items={cart.items}
            onSetQuantity={cart.setQuantity}
            onRemove={cart.removeItem}
            onClear={cart.clear}
          />
        )}
      </div>
    </main>
  );
}
