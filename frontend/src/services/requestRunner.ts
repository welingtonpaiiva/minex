// Coalesce refresh signals while a request is running. Disposing a view
// cancels its HTTP request and any pending refresh.
export function createRequestRunner(work: (signal: AbortSignal) => Promise<void>) {
  let running: Promise<void> | undefined;
  let pending = false, disposed = false;
  const controller = new AbortController();
  function run(): Promise<void> {
      if (disposed) return Promise.resolve();
      pending = true;
      if (!running) {
        running = Promise.resolve().then(async () => {
          while (pending && !disposed) {
            pending = false;
            await work(controller.signal);
          }
        }).finally(() => { running = undefined; if (pending && !disposed) return run(); });
      }
      return running;
    }
  return {
    run,
    dispose() { disposed = true; pending = false; controller.abort(); }
  };
}
