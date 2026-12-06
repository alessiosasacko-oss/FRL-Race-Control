/**
 * Runs `work` for every item, at most `limit` at the same time. An error of one
 * item is reported to `onError` and does not stop the others.
 */
export async function runWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<void>,
  onError: (error: unknown, item: T) => void = () => undefined,
): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++];
      try {
        await work(item);
      } catch (error: unknown) {
        onError(error, item);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
}
