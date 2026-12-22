import { useState } from 'react';
import { Package } from 'lucide-react';
import { usePhoto } from '../hooks/usePhoto';
import './MaterialPhoto.css';

export function MaterialPhoto({ src, name, size = 'thumbnail' }: { src?: string; name: string; size?: 'thumbnail' | 'preview' }) {
  const url = usePhoto(src, true), [failedUrl, setFailedUrl] = useState('');
  return <span className={'material-photo ' + size}>
    {url && url !== failedUrl ? <img src={url} alt={'Foto de ' + name} loading="lazy" decoding="async" onError={() => setFailedUrl(url)}/>
      : <Package aria-label={'Sem foto de ' + name} size={size === 'preview' ? 48 : 25}/>}
  </span>;
}
