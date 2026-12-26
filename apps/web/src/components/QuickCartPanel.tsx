import { FileDown, Minus, Plus, Trash2 } from 'lucide-react';
import { formatPrice } from '../utils/formatters';
import { getQuickCartItemCount, getQuickCartTotals } from '../utils/quickCart';
import type { QuickCartItem } from '../utils/quickCart';

interface QuickCartPanelProps {
  items: QuickCartItem[];
  onSetQuantity: (id: string, quantity: number) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
}

export function QuickCartPanel({
  items,
  onSetQuantity,
  onRemove,
  onClear,
}: QuickCartPanelProps) {
  const itemCount = getQuickCartItemCount(items);
  const totals = getQuickCartTotals(items);

  if (items.length === 0) return null;

  const clearCart = () => {
    if (window.confirm('¿Querés vaciar toda la cuenta?')) onClear();
  };

  const downloadPdf = async () => {
    try {
      const { downloadQuickCartPdf } = await import('../lib/quickCartPdf');
      downloadQuickCartPdf(items);
    } catch (error) {
      console.error('No se pudo generar el presupuesto en PDF.', error);
      window.alert('No se pudo generar el presupuesto en PDF. Intentá nuevamente.');
    }
  };

  return (
    <aside
      aria-label="Cuenta rápida"
      className="flex max-h-[70vh] w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-orange-200 bg-white shadow-lg shadow-slate-900/10 lg:sticky lg:top-[4.5rem] lg:max-h-[calc(100vh-5.5rem)] lg:w-80 lg:shrink-0 xl:w-[360px]"
    >
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-orange-100 bg-orange-50/60 px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-tight text-blue-950">Cuenta rápida</h2>
          <p className="mt-0.5 text-sm font-medium text-slate-600">
            {itemCount} {itemCount === 1 ? 'artículo sumado' : 'artículos sumados'}
          </p>
        </div>
        <button
          type="button"
          onClick={clearCart}
          className="min-h-11 shrink-0 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-200"
        >
          Vaciar
        </button>
      </header>

      <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto px-4">
        {items.map((item) => (
          <li key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 py-2">
            <div className="min-w-0">
              <p
                title={item.name}
                className="line-clamp-2 break-words font-semibold leading-5 text-slate-900"
              >
                {item.name}
              </p>
              <p className="mt-0.5 whitespace-nowrap text-sm tabular-nums text-slate-600">
                {formatPrice(item.price, item.currency)} c/u
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => onSetQuantity(item.id, item.quantity - 1)}
                aria-label={`Restar una unidad de ${item.name}`}
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-blue-950 transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-200"
              >
                <Minus className="h-5 w-5" />
              </button>
              <span
                aria-label={`Cantidad: ${item.quantity}`}
                className="min-w-8 text-center text-lg font-semibold tabular-nums text-blue-950"
              >
                {item.quantity}
              </span>
              <button
                type="button"
                onClick={() => onSetQuantity(item.id, item.quantity + 1)}
                aria-label={`Sumar una unidad de ${item.name}`}
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-blue-950 transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-200"
              >
                <Plus className="h-5 w-5" />
              </button>
            </div>
            <p className="self-center font-bold tabular-nums text-emerald-700">
              {formatPrice(item.price * item.quantity, item.currency)}
            </p>
            <button
              type="button"
              onClick={() => onRemove(item.id)}
              aria-label={`Quitar ${item.name} de la cuenta`}
              className="flex h-11 w-11 items-center justify-center justify-self-end rounded-lg text-red-700 transition hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-200"
            >
              <Trash2 className="h-5 w-5" />
            </button>
          </li>
        ))}
      </ul>

      <footer className="shrink-0 border-t border-orange-100 bg-orange-50/60 px-4 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="shrink-0 text-sm font-semibold text-slate-700">Total a cobrar</p>
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-x-3 gap-y-1">
            {totals.map((total) => (
              <p
                key={total.currency}
                className="whitespace-nowrap text-2xl font-bold tabular-nums text-emerald-700"
              >
                {formatPrice(total.amount, total.currency)}
              </p>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void downloadPdf()}
            title="Descargar presupuesto en PDF"
            aria-label="Descargar presupuesto en PDF"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-orange-200 bg-white text-blue-950 transition hover:bg-orange-100 focus:outline-none focus:ring-2 focus:ring-orange-300"
          >
            <FileDown aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
      </footer>
    </aside>
  );
}