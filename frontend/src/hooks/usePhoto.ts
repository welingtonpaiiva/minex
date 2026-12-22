import { useEffect, useState } from 'react';
import { acquirePhoto } from '../services/authenticatedPhotos';

export function usePhoto(src?: string, allowStatic = false) {
  const [photo, setPhoto] = useState({ src: '', url: '' });
  useEffect(() => {
    if (!src) return;
    if (src.startsWith('data:image/') || (allowStatic && src.startsWith('/images/'))) {
      setPhoto({ src, url: src }); return;
    }
    if (!src.startsWith('/api/fotos/') && !src.startsWith('/api/materiais/fotos/')) return;
    let active = true;
    const lease = acquirePhoto(src);
    lease.promise.then(url => { if (active) setPhoto({ src, url }); }).catch(() => {
      if (active) setPhoto({ src, url: '' });
    });
    return () => { active = false; lease.release(); };
  }, [src, allowStatic]);
  return photo.src === src ? photo.url : '';
}
