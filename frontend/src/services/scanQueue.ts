export function createScanQueue(work: (code: string, signal: AbortSignal) => Promise<void>,
  onBusy: (busy: boolean) => void, onError: (error: unknown) => void, limit = 32) {
  const controller = new AbortController(), codes: string[] = [];
  let running: Promise<void> | undefined, disposed = false;
  function start(): Promise<void> {
    running = Promise.resolve().then(async () => {
      while (codes.length && !disposed) {
        try { await work(codes.shift()!, controller.signal); }
        catch (error) { if (!disposed) onError(error); }
      }
    }).finally(() => {
      running = undefined;
      if (codes.length && !disposed) return start();
      if (!disposed) onBusy(false);
    });
    return running;
  }
  return {
    enqueue(code: string) {
      if (disposed || !code.trim()) return false;
      if (codes.length >= limit) { onError(new Error('Há muitas leituras na fila. Aguarde o processamento e leia o item novamente.')); return false; }
      codes.push(code.trim());
      if (!running) {
        start();
        onBusy(true);
      }
      return true;
    },
    idle() { return running || Promise.resolve(); },
    dispose() { disposed = true; codes.length = 0; controller.abort(); }
  };
}
