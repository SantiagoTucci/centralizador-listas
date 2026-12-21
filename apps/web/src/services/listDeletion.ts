interface DeleteListBatchResult {
  deleted: boolean;
  remaining: number;
}

const RETRY_DELAYS_MS = [3000, 6000, 10000, 10000, 10000];
const SUCCESSFUL_BATCH_DELAY_MS = 500;

function isRetryableD1Error(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if ('status' in error && error.status === 503) return true;
  return /overloaded|too many resources/i.test(error.message);
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function deleteListIncrementally(
  listId: string,
  initialRemaining: number,
  deleteBatch: (id: string) => Promise<DeleteListBatchResult>,
  onProgress: (remaining: number, waitingForD1: boolean) => void,
  wait: (milliseconds: number) => Promise<void> = delay
): Promise<void> {
  const requestBatch = async (remaining: number): Promise<DeleteListBatchResult> => {
    for (let retries = 0; ; retries += 1) {
      try {
        return await deleteBatch(listId);
      } catch (error) {
        if (!isRetryableD1Error(error) || retries >= RETRY_DELAYS_MS.length) {
          throw error;
        }
        onProgress(remaining, true);
        await wait(RETRY_DELAYS_MS[retries]);
      }
    }
  };

  let result = await requestBatch(initialRemaining);
  onProgress(result.remaining, false);
  while (!result.deleted) {
    await wait(SUCCESSFUL_BATCH_DELAY_MS);
    result = await requestBatch(result.remaining);
    onProgress(result.remaining, false);
  }
}
