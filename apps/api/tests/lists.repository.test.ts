import { describe, expect, it } from 'vitest';
import { ListsRepository } from '../src/repositories/lists.repository';

interface TestRow {
  id: string;
  listId: string;
  name: string;
}

function createDatabaseMock() {
  const lists: TestRow[] = [
    { id: 'older-list', listId: 'older-list', name: 'San Antonio 21-12-26' },
    { id: 'newer-list', listId: 'newer-list', name: 'San Antonio 21-12-26' },
  ];
  const products: TestRow[] = [];
  const priceItems: TestRow[] = [];
  const searchIndex = new Set<string>();
  const batchSizes: number[] = [];
  const deletedRowCounts: number[] = [];
  const deleteQueries: string[] = [];

  for (let index = 0; index < 5505; index += 1) {
    const id = `older-product-${index}`;
    products.push({ id, listId: 'older-list', name: `Product ${index}` });
    priceItems.push({ id: `older-price-${index}`, listId: 'older-list', name: `Product ${index}` });
    searchIndex.add(id);
  }
  products.push({ id: 'newer-product', listId: 'newer-list', name: 'Keep this product' });
  priceItems.push({ id: 'newer-price', listId: 'newer-list', name: 'Keep this product' });
  searchIndex.add('newer-product');

  const database = {
    prepare(sql: string) {
      const statement = {
        sql,
        values: [] as unknown[],
        bind(...values: unknown[]) {
          statement.values = values;
          return statement;
        },
        async first() {
          const table = sql.match(/FROM (price_items|products) WHERE list_id/)?.[1];
          if (!table) throw new Error(`Unexpected first query: ${sql}`);
          const rows = table === 'price_items' ? priceItems : products;
          const count = rows.filter((row) => row.listId === statement.values[0]).length;
          return { row_count: count };
        },
      };
      return statement;
    },
    async batch(statements: Array<{ sql: string; values: unknown[] }>) {
      batchSizes.push(statements.length);
      return statements.map(({ sql, values }) => {
        const table = sql.match(/DELETE FROM (price_items|products|price_lists)/)?.[1];
        if (table === 'price_items' || table === 'products') deleteQueries.push(sql);
        if (table === 'price_lists') {
          const before = lists.length;
          const listIndex = lists.findIndex((list) => list.id === values[0]);
          if (listIndex !== -1) lists.splice(listIndex, 1);
          return { meta: { changes: before - lists.length } };
        }

        if (table !== 'price_items' && table !== 'products') {
          throw new Error(`Unexpected delete statement: ${sql}`);
        }
        const rows = table === 'price_items' ? priceItems : products;
        const listId = String(values[0]);
        const limit = Number(sql.match(/LIMIT (\d+)/)?.[1]);
        const matchingRows = rows.filter((row) => row.listId === listId).slice(0, limit);
        const matchingIds = new Set(matchingRows.map((row) => row.id));
        const remainingRows = rows.filter((row) => !matchingIds.has(row.id));
        rows.splice(0, rows.length, ...remainingRows);
        if (table === 'products') {
          for (const row of matchingRows) searchIndex.delete(row.id);
        }
        deletedRowCounts.push(matchingRows.length);
        return { meta: { changes: matchingRows.length } };
      });
    },
  };

  return {
    database: database as unknown as D1Database,
    lists,
    products,
    priceItems,
    searchIndex,
    batchSizes,
    deletedRowCounts,
    deleteQueries,
  };
}

describe('ListsRepository.deleteList', () => {
  it('borra productos, precios e índice de búsqueda en lotes y conserva listas homónimas', async () => {
    const fixture = createDatabaseMock();
    const repository = new ListsRepository(fixture.database);

    const deleted = await repository.deleteList('older-list');

    expect(deleted).toBe(true);
    expect(fixture.lists.map((list) => list.id)).toEqual(['newer-list']);
    expect(fixture.products.map((product) => product.id)).toEqual(['newer-product']);
    expect(fixture.priceItems.map((price) => price.id)).toEqual(['newer-price']);
    expect([...fixture.searchIndex]).toEqual(['newer-product']);
    expect(fixture.deletedRowCounts.reduce((sum, count) => sum + count, 0)).toBe(11_010);
    expect(fixture.deletedRowCounts.every((count) => count <= 200)).toBe(true);
    expect(fixture.batchSizes.every((size) => size <= 100)).toBe(true);
    expect(fixture.deleteQueries).toContain(
      'DELETE FROM products\n      WHERE rowid IN (\n        SELECT rowid FROM products WHERE list_id = ? LIMIT 200\n      )'
    );
    expect(
      fixture.deleteQueries.every((sql) =>
        /^DELETE FROM (price_items|products)\s+WHERE rowid IN \(\s*SELECT rowid FROM \1 WHERE list_id = \? LIMIT 200\s*\)/.test(
          sql
        )
      )
    ).toBe(true);
  });
});
