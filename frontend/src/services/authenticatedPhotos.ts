import { api } from './api';
import { createPhotoCache } from './photoCache';

let session: string | null = null;
const cache = createPhotoCache(async (src, signal) =>
  (await api.get<Blob>(src.replace(/^\/api/, ''), { responseType: 'blob', signal })).data);

export function clearAuthenticatedPhotos() { cache.clear(); session = null; }
export function acquirePhoto(src: string) {
  const token = localStorage.getItem('casa_da_lanterna_token');
  if (session !== token) { cache.clear(); session = token; }
  return cache.acquire(src);
}
