import { useEffect, useState } from 'react';
import {
  addQuickCartItem,
  clearQuickCart,
  removeQuickCartItem,
  setQuickCartItemQuantity,
} from '../utils/quickCart';
import type { QuickCartItem, QuickCartProduct } from '../utils/quickCart';

const STORAGE_KEY = 'ferresur-quick-cart';

interface QuickCartState {
  items: QuickCartItem[];
  storageError: string | null;
  dirty: boolean;
}

interface StoredQuickCartItem extends Omit<QuickCartItem, 'code'> {
  code?: string | null;
}

function isStoredQuickCartItem(value: unknown): value is StoredQuickCartItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    (item.code === undefined || item.code === null || typeof item.code === 'string') &&
    typeof item.name === 'string' &&
    typeof item.price === 'number' &&
    Number.isFinite(item.price) &&
    typeof item.currency === 'string' &&
    typeof item.quantity === 'number' &&
    Number.isInteger(item.quantity) &&
    item.quantity > 0
  );
}

function readQuickCart(): QuickCartState {
  try {
    const saved = window.sessionStorage.getItem(STORAGE_KEY);
    if (!saved) return { items: [], storageError: null, dirty: false };
    const parsed: unknown = JSON.parse(saved);
    if (!Array.isArray(parsed) || !parsed.every(isStoredQuickCartItem)) {
      throw new Error('El contenido guardado no es válido.');
    }
    return {
      items: parsed.map((item) => ({ ...item, code: item.code ?? null })),
      storageError: null,
      dirty: false,
    };
  } catch {
    return {
      items: [],
      storageError: 'No se pudo recuperar la cuenta guardada. Podés seguir sumando productos.',
      dirty: false,
    };
  }
}

export function useQuickCart() {
  const [state, setState] = useState<QuickCartState>(readQuickCart);

  useEffect(() => {
    if (!state.dirty) return;
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state.items));
      setState((current) => ({ ...current, storageError: null, dirty: false }));
    } catch {
      setState((current) => ({
        ...current,
        storageError: 'La cuenta sigue disponible en esta pantalla, pero no se pudo guardar.',
        dirty: false,
      }));
    }
  }, [state.dirty, state.items]);

  const updateItems = (items: QuickCartItem[]) => {
    setState((current) => ({ ...current, items, dirty: true }));
  };

  return {
    items: state.items,
    storageError: state.storageError,
    addItem: (product: QuickCartProduct) => updateItems(addQuickCartItem(state.items, product)),
    setQuantity: (id: string, quantity: number) =>
      updateItems(setQuickCartItemQuantity(state.items, id, quantity)),
    removeItem: (id: string) => updateItems(removeQuickCartItem(state.items, id)),
    clear: () => updateItems(clearQuickCart()),
  };
}
