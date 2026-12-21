import { describe, expect, it } from 'vitest';
import { ListsRepository } from '../src/repositories/lists.repository';

interface TestRow {
  id: string;
  listId: string;
  name: string;
  productId?: string;
}

function createDatabaseMock() {
  const lists: TestRow[] = [
    { id: 'older-list', listId: 'older-list', name: 'San Antonio 21-12-26' },
    { id: 'newer-list', listId: 'newer-list', name: 'San Antonio 21-12-26' },
  ];
  const products: TestRow[] = [];
  const priceItems: TestRow[] = [];
  const searchIndex = new Set<string>();
  const deletedRowCounts: number[] = [];

  for (let index = 0; index < 5505; index += 1) {
    const id = `older-product-${index}`;
    products.push({ id, listId: 'older-list', name: `Product ${index}` });
    priceItems.push({
      id: `older-price-${index}`,
      listId: 'older-list',
      name: `Product ${index}`,
      productId: id,
    });
    searchIndex.add(id);
  }
  products.push({ id: 'newer-product', listId: 'newer-list', name: 'Keep this product' });
  priceItems.push({
    id: 'newer-price',
    listId: 'newer-list',
    name: 'Keep this product',
    productId: 'newer-product',
  });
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
          if (sql === 'SELECT r2_object_key FROM price_lists WHERE id = ?') {
            return lists.some((list) => list.id === statement.values[0])
              ? { r2_object_key: null }
              : null;
          }
          if (sql === 'SELECT COUNT(*) AS row_count FROM products WHERE list_id = ?') {
            return {
              row_count: products.filter((row) => row.listId === statement.values[0]).length,
            };
          }
          throw new Error(`Unexpected first query: ${sql}`);
        },
        async run() {
          if (
            !/^DELETE FROM products\s+WHERE rowid IN \(\s*SELECT rowid FROM products WHERE list_id = \? LIMIT 200\s*\)/.test(
              sql
            ) &&
            sql !== 'DELETE FROM price_lists WHERE id = ?'
          ) {
            throw new Error(`Unexpected delete statement: ${sql}`);
          }
          if (sql === 'DELETE FROM price_lists WHERE id = ?') {
            const listIndex = lists.findIndex((list) => list.id === statement.values[0]);
            if (listIndex === -1) return { meta: { changes: 0 } };
            lists.splice(listIndex, 1);
            return { meta: { changes: 1 } };
          }

          const listId = String(statement.values[0]);
          const matchingRows = products.filter((row) => row.listId === listId).slice(0, 200);
          const matchingIds = new Set(matchingRows.map((row) => row.id));
          products.splice(
            0,
            products.length,
            ...products.filter((row) => !matchingIds.has(row.id))
          );
          priceItems.splice(
            0,
            priceItems.length,
            ...priceItems.filter((row) => !row.productId || !matchingIds.has(row.productId))
          );
          for (const row of matchingRows) searchIndex.delete(row.id);
          deletedRowCounts.push(matchingRows.length);
          return { meta: { changes: matchingRows.length } };
        },
      };
      return statement;
    },
  };

  return {
    database: database as unknown as D1Database,
    lists,
    products,
    priceItems,
    searchIndex,
    deletedRowCounts,
  };
}

describe('ListsRepository.deleteList', () => {
  it('borra como máximo 200 productos por paso y conserva listas homónimas', async () => {
    const fixture = createDatabaseMock();
    const repository = new ListsRepository(fixture.database);

    let result = { deleted: false, remaining: 5505 };
    let steps = 0;
    while (!result.deleted) {
      result = await repository.deleteListBatch('older-list');
      steps += 1;
      expect(result.remaining).toBe(Math.max(5505 - steps * 200, 0));
      expect(result.deleted).toBe(result.remaining === 0);
    }

    expect(steps).toBe(28);
    expect(fixture.lists.map((list) => list.id)).toEqual(['newer-list']);
    expect(fixture.products.map((product) => product.id)).toEqual(['newer-product']);
    expect(fixture.priceItems.map((price) => price.id)).toEqual(['newer-price']);
    expect([...fixture.searchIndex]).toEqual(['newer-product']);
    expect(fixture.deletedRowCounts.reduce((sum, count) => sum + count, 0)).toBe(5505);
    expect(fixture.deletedRowCounts.every((count) => count <= 200)).toBe(true);

    const alreadyDeleted = await repository.deleteListBatch('older-list');
    expect(alreadyDeleted).toEqual({ deleted: true, remaining: 0 });
  });
});
