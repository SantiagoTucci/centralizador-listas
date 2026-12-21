export interface QuickCartProduct {
  id: string;
  code: string | null;
  name: string;
  price: number;
  currency: string;
}

export interface QuickCartItem extends QuickCartProduct {
  quantity: number;
}

export interface QuickCartTotal {
  currency: string;
  amount: number;
}

export function addQuickCartItem(
  items: QuickCartItem[],
  product: QuickCartProduct
): QuickCartItem[] {
  const existing = items.find((item) => item.id === product.id);
  if (existing) {
    return items.map((item) =>
      item.id === product.id
        ? { ...item, code: product.code, quantity: item.quantity + 1 }
        : item
    );
  }
  return [...items, { ...product, quantity: 1 }];
}

export function setQuickCartItemQuantity(
  items: QuickCartItem[],
  id: string,
  quantity: number
): QuickCartItem[] {
  if (quantity <= 0) return items.filter((item) => item.id !== id);
  return items.map((item) => (item.id === id ? { ...item, quantity } : item));
}

export function removeQuickCartItem(items: QuickCartItem[], id: string): QuickCartItem[] {
  return items.filter((item) => item.id !== id);
}

export function clearQuickCart(): QuickCartItem[] {
  return [];
}

export function getQuickCartItemCount(items: QuickCartItem[]): number {
  return items.reduce((count, item) => count + item.quantity, 0);
}

export function getQuickCartTotals(items: QuickCartItem[]): QuickCartTotal[] {
  const totals = new Map<string, number>();
  for (const item of items) {
    const currency = item.currency.toUpperCase();
    totals.set(currency, (totals.get(currency) ?? 0) + item.price * item.quantity);
  }
  return Array.from(totals, ([currency, amount]) => ({
    currency,
    amount: Math.round(amount),
  }));
}
