/** Deduplicate identical in-flight reads only; never retain completed results. */
export function createRequestCoordinator<T>() {
  const pending = new Map<string, Promise<T>>();
  return (key: string, run: () => Promise<T>): Promise<T> => {
    const existing = pending.get(key);
    if (existing) return existing;
    const promise = Promise.resolve().then(run);
    pending.set(key, promise);
    const cleanup = () => { if (pending.get(key) === promise) pending.delete(key); };
    void promise.then(cleanup, cleanup);
    return promise;
  };
}
