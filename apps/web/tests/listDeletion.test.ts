import { describe, expect, it, vi } from 'vitest';
import { deleteListIncrementally } from '../src/services/listDeletion';

describe('borrado incremental de listas', () => {
  it('reintenta errores de sobrecarga con backoff y continúa hasta completar', async () => {
    const wait = vi.fn(async () => {});
    const deleteBatch = vi
      .fn()
      .mockRejectedValueOnce(new Error('D1_ERROR: DB is overloaded'))
      .mockRejectedValueOnce(new Error('Too many resources consumed'))
      .mockResolvedValueOnce({ deleted: false, remaining: 150 })
      .mockResolvedValueOnce({ deleted: true, remaining: 0 });
    const onProgress = vi.fn();

    await deleteListIncrementally('list-1', 300, deleteBatch, onProgress, wait);

    expect(deleteBatch).toHaveBeenCalledTimes(4);
    expect(deleteBatch).toHaveBeenCalledWith('list-1');
    expect(wait.mock.calls).toEqual([[3000], [6000], [500]]);
    expect(onProgress).toHaveBeenCalledWith(300, true);
    expect(onProgress).toHaveBeenCalledWith(150, false);
    expect(onProgress).toHaveBeenCalledWith(0, false);
  });

  it('reintenta errores HTTP 503 incluso si el mensaje no menciona D1', async () => {
    const unavailable = Object.assign(new Error('Service Unavailable'), { status: 503 });
    const deleteBatch = vi
      .fn()
      .mockRejectedValueOnce(unavailable)
      .mockResolvedValueOnce({ deleted: true, remaining: 0 });

    await deleteListIncrementally('list-1', 1, deleteBatch, () => {}, async () => {});

    expect(deleteBatch).toHaveBeenCalledTimes(2);
  });
});
