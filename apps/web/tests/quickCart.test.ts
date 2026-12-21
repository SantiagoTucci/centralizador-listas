import { describe, expect, it } from 'vitest';
import {
  addQuickCartItem,
  clearQuickCart,
  getQuickCartItemCount,
  getQuickCartTotals,
  removeQuickCartItem,
  setQuickCartItemQuantity,
} from '../src/utils/quickCart';
import type { QuickCartItem, QuickCartProduct } from '../src/utils/quickCart';

const tornillo: QuickCartProduct = {
  id: 'item-1',
  code: 'TOR-01',
  name: 'Tornillo',
  price: 125.4,
  currency: 'ARS',
};

describe('cuenta rápida', () => {
  it('suma productos e incrementa la cantidad del mismo producto', () => {
    const one = addQuickCartItem([], tornillo);
    const two = addQuickCartItem(one, tornillo);

    expect(one).toHaveLength(1);
    expect(two).toEqual([{ ...tornillo, quantity: 2 }]);
    expect(getQuickCartItemCount(two)).toBe(2);
    expect(two[0].code).toBe('TOR-01');
  });

  it('calcula el total y lo redondea sin centavos', () => {
    const items: QuickCartItem[] = [
      { ...tornillo, quantity: 2 },
      {
        id: 'item-2',
        code: null,
        name: 'Tuerca',
        price: 50.25,
        currency: 'ARS',
        quantity: 1,
      },
    ];

    expect(getQuickCartTotals(items)).toEqual([{ currency: 'ARS', amount: 301 }]);
  });

  it('mantiene separados los totales de monedas distintas', () => {
    const items: QuickCartItem[] = [
      { ...tornillo, quantity: 1 },
      {
        id: 'item-2',
        code: 'HER-02',
        name: 'Herramienta',
        price: 4.5,
        currency: 'USD',
        quantity: 2,
      },
    ];

    expect(getQuickCartTotals(items)).toEqual([
      { currency: 'ARS', amount: 125 },
      { currency: 'USD', amount: 9 },
    ]);
  });

  it('permite cambiar cantidad, quitar un producto y vaciar la cuenta', () => {
    const items = addQuickCartItem([], tornillo);
    const increased = setQuickCartItemQuantity(items, tornillo.id, 3);

    expect(increased[0].quantity).toBe(3);
    expect(removeQuickCartItem(increased, tornillo.id)).toEqual([]);
    expect(clearQuickCart()).toEqual([]);
    expect(setQuickCartItemQuantity(items, tornillo.id, 0)).toEqual([]);
  });
});
