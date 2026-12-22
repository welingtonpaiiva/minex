type PhotoEntry = { users: number; controller: AbortController; promise: Promise<string>; url?: string };

export function createPhotoCache(load: (src: string, signal: AbortSignal) => Promise<Blob>, limit = 96,
  createUrl = (blob: Blob) => URL.createObjectURL(blob), revokeUrl = (url: string) => URL.revokeObjectURL(url)) {
  const entries = new Map<string, PhotoEntry>();
  function remove(src: string, entry: PhotoEntry) {
    if (entries.get(src) === entry) entries.delete(src);
    entry.controller.abort(); if (entry.url) revokeUrl(entry.url);
  }
  function trim() {
    for (const [src, entry] of entries) {
      if (entries.size <= limit) break;
      if (!entry.users) remove(src, entry);
    }
  }
  return {
    acquire(src: string) {
      let entry = entries.get(src);
      if (!entry) {
        const controller = new AbortController();
        entry = { users: 0, controller, promise: Promise.resolve('') };
        const current = entry;
        current.promise = Promise.resolve().then(() => {
          if (controller.signal.aborted) throw new Error('Leitura de foto cancelada');
          return load(src, controller.signal);
        }).then(blob => {
          if (controller.signal.aborted) throw new Error('Leitura de foto cancelada');
          current.url = createUrl(blob); return current.url;
        }).catch(error => { remove(src, current); throw error; });
        entries.set(src, current);
      } else { entries.delete(src); entries.set(src, entry); }
      entry.users++; const current = entry; let released = false;
      trim();
      return { promise: current.promise, release() {
        if (released) return; released = true; current.users--;
        if (!current.users && !current.url) remove(src, current);
        trim();
      } };
    },
    clear() { for (const [src, entry] of entries) remove(src, entry); }
  };
}
