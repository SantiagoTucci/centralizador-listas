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

  const clearCart = () => {
    if (window.confirm('¿Querés vaciar toda la cuenta?')) onClear();
  };

  return (
    <div className="sticky top-16 z-10 -mx-4 mb-6 border-y border-orange-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10 2xl:-mx-14 2xl:px-14">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-[140px]">
          <p className="text-sm font-semibold text-blue-950">Cuenta rápida</p>
          <p className="text-sm text-slate-600">
            {itemCount} {itemCount === 1 ? 'artículo' : 'artículos'}
          </p>
        </div>
        <div className="min-w-[130px] flex-1 text-right sm:flex-none">
          <p className="text-xs font-medium text-slate-600">Total a cobrar</p>
          {totals.length === 0 ? (
            <p className="text-xl font-bold tabular-nums text-emerald-700">$ 0</p>
          ) : (
            <div className="flex flex-wrap justify-end gap-x-3">
              {totals.map((total) => (
                <p
                  key={total.currency}
                  className="text-xl font-bold tabular-nums text-emerald-700"
                >
                  {formatPrice(total.amount, total.currency)}
                </p>
              ))}
            </div>
          )}
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <button
            type="button"
            onClick={() => setShowDetails((visible) => !visible)}
            aria-expanded={showDetails}
            className="min-h-11 flex-1 rounded-xl bg-blue-950 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-900 focus:outline-none focus:ring-2 focus:ring-blue-950/30 sm:flex-none"
          >
            {showDetails ? 'Ocultar cuenta' : 'Ver cuenta'}
          </button>
          <button
            type="button"
            onClick={clearCart}
            disabled={items.length === 0}
            className="min-h-11 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-200 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Vaciar
          </button>
        </div>
      </div>

      {showDetails && (
        <div className="mt-3 border-t border-slate-200 pt-3">
          {items.length === 0 ? (
            <p className="py-2 text-sm text-slate-500">Todavía no sumaste productos.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
                >
                  <div className="min-w-[180px] flex-1">
                    <p className="font-medium text-slate-900">{item.name}</p>
                    <p className="text-sm tabular-nums text-slate-600">
                      {formatPrice(item.price, item.currency)} c/u
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSetQuantity(item.id, item.quantity - 1)}
                      aria-label={`Restar una unidad de ${item.name}`}
                      className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-blue-950 hover:bg-slate-100"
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
                      className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-blue-950 hover:bg-slate-100"
                    >
                      <Plus className="h-5 w-5" />
                    </button>
                  </div>
                  <p className="w-28 text-right font-bold tabular-nums text-emerald-700">
                    {formatPrice(item.price * item.quantity, item.currency)}
                  </p>
                  <button
                    type="button"
                    onClick={() => onRemove(item.id)}
                    aria-label={`Quitar ${item.name} de la cuenta`}
                    className="flex h-11 w-11 items-center justify-center rounded-lg text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-5 w-5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
