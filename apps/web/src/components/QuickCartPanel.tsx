import { useState } from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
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
  const [showDetails, setShowDetails] = useState(false);
  const itemCount = getQuickCartItemCount(items);
  const totals = getQuickCartTotals(items);

  if (items.length === 0) return null;

  const clearCart = () => {
    if (window.confirm('¿Querés vaciar toda la cuenta?')) onClear();
  };

  return (
    <aside className="fixed bottom-4 right-4 z-30 w-[calc(100vw-2rem)] max-w-sm rounded-2xl border border-orange-200 bg-white/95 p-4 shadow-xl shadow-slate-900/15 backdrop-blur sm:bottom-6 sm:right-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-950">
            {itemCount} {itemCount === 1 ? 'artículo sumado' : 'artículos sumados'}
          </p>
          <p className="mt-1 text-xs font-medium text-slate-600">Total a cobrar</p>
          <div className="flex flex-wrap gap-x-3">
            {totals.map((total) => (
              <p
                key={total.currency}
                className="text-2xl font-bold tabular-nums text-emerald-700"
              >
                {formatPrice(total.amount, total.currency)}
              </p>
            ))}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => setShowDetails(true)}
            aria-expanded={showDetails}
            className="min-h-11 rounded-xl bg-blue-950 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-900 focus:outline-none focus:ring-2 focus:ring-blue-950/30"
          >
            Ver cuenta
          </button>
          <button
            type="button"
            onClick={clearCart}
            className="min-h-11 rounded-lg px-3 text-sm font-medium text-slate-600 transition hover:bg-red-50 hover:text-red-700 focus:outline-none focus:ring-2 focus:ring-red-200"
          >
            Vaciar
          </button>
        </div>
      </div>

      {showDetails && (
        <div className="mt-4 border-t border-slate-200 pt-3">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-blue-950">Detalle de la cuenta</h2>
            <button
              type="button"
              onClick={() => setShowDetails(false)}
              aria-label="Minimizar cuenta"
              className="min-h-11 rounded-lg px-3 text-sm font-medium text-blue-950 transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-950/20"
            >
              Minimizar
            </button>
          </div>
          <ul className="max-h-[45vh] divide-y divide-slate-100 overflow-y-auto">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-900">{item.name}</p>
                  <p className="text-sm tabular-nums text-slate-600">
                    {formatPrice(item.price, item.currency)} c/u
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onSetQuantity(item.id, item.quantity - 1)}
                    aria-label={`Restar una unidad de ${item.name}`}
                    className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-blue-950 transition hover:bg-slate-100"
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
                    className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-blue-950 transition hover:bg-slate-100"
                  >
                    <Plus className="h-5 w-5" />
                  </button>
                </div>
                <p className="w-24 text-right font-bold tabular-nums text-emerald-700">
                  {formatPrice(item.price * item.quantity, item.currency)}
                </p>
                <button
                  type="button"
                  onClick={() => onRemove(item.id)}
                  aria-label={`Quitar ${item.name} de la cuenta`}
                  className="flex h-11 w-11 items-center justify-center rounded-lg text-red-700 transition hover:bg-red-50"
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
