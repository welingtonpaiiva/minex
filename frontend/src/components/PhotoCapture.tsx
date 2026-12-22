import { useState, useRef, useEffect } from 'react';
import { Camera, Upload, Check, RotateCcw } from 'lucide-react';
import { Avatar, Notice } from './ui';
import { MaterialPhoto } from './MaterialPhoto';
function compress(source: CanvasImageSource, width: number, height: number) {
  const canvas=document.createElement('canvas'), ratio=Math.min(640/width,640/height,1);
  canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
  const context=canvas.getContext('2d');if(!context)throw new Error('Não foi possível processar a foto');
  context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(source,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/jpeg',.82);
}
export function PhotoCapture({value,name,onChange,kind='person',disabled=false,onBusyChange}:{value?:string;name:string;onChange:(photo:string)=>void;kind?:'person'|'material';disabled?:boolean;onBusyChange?:(busy:boolean)=>void}){
  const [active,setActive]=useState(false),[preview,setPreview]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null),mounted=useRef(true),file=useRef<HTMLInputElement>(null);
  function processing(value:boolean){setBusy(value);onBusyChange?.(value);}
  function stop(){stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;setActive(false);}
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;stream.current?.getTracks().forEach(t=>t.stop());};},[]);
  useEffect(()=>{if(active&&video.current&&stream.current){video.current.srcObject=stream.current;void video.current.play().catch(()=>setError('Não foi possível reproduzir a câmera.'));}},[active]);
  async function camera(){if(disabled||busy)return;setError('');processing(true);setPreview('');onChange('');try{
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('Câmera indisponível. Use localhost ou HTTPS e verifique a webcam.');
    const media=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:640},height:{ideal:640}},audio:false});
    if(!mounted.current){media.getTracks().forEach(t=>t.stop());return;}stream.current=media;setActive(true);
  }catch(e:any){setError(e.name==='NotAllowedError'?'Permita o acesso à câmera no navegador.':e.name==='NotFoundError'?'Nenhuma webcam encontrada.':e.message||'Não foi possível acessar a câmera.');}finally{if(mounted.current)processing(false);}}
  function capture(){if(disabled||!video.current?.videoWidth)return;try{const photo=compress(video.current,video.current.videoWidth,video.current.videoHeight);onChange(photo);setPreview(photo);stop();}catch(e:any){setError(e.message||'Não foi possível preparar a foto.');}}
  async function select(selected?:File){if(disabled||busy)return;setError('');if(!selected)return;processing(true);try{if(!['image/jpeg','image/png','image/webp'].includes(selected.type))throw new Error('Selecione uma imagem JPEG, PNG ou WebP.');if(selected.size>8*1024*1024)throw new Error('Selecione uma foto de até 8 MB.');const bitmap=await createImageBitmap(selected);if(bitmap.width*bitmap.height>25000000){bitmap.close();throw new Error('A imagem é muito grande. Use até 25 megapixels.');}const photo=compress(bitmap,bitmap.width,bitmap.height);bitmap.close();if(!mounted.current)return;stop();onChange(photo);setPreview(photo);}catch(e:any){setError(e.message||'Arquivo de imagem inválido.');}finally{if(mounted.current)processing(false);if(file.current)file.current.value='';}}
  return <div className="photo-editor"><div className="photo-editor-top">{kind==='material'?<MaterialPhoto src={value} name={name||'Equipamento'} size="preview"/>:<Avatar src={value} name={name||'Colaborador'} large/>}<div className="photo-actions"><button type="button" className="button secondary" disabled={busy||disabled} onClick={camera}><Camera size={18}/>{busy?'Abrindo câmera…':'Tirar foto'}</button><button type="button" className="button secondary" disabled={busy||disabled} onClick={()=>file.current?.click()}><Upload size={18}/>Selecionar foto</button><input ref={file} type="file" disabled={busy||disabled} accept="image/jpeg,image/png,image/webp" hidden onChange={e=>void select(e.target.files?.[0])}/></div></div><Notice message={error}/>{active&&<><video ref={video} autoPlay playsInline muted/><div className="photo-actions"><button className="button primary" type="button" disabled={disabled} onClick={capture}><Camera size={18}/>Capturar</button><button className="button secondary" type="button" disabled={disabled} onClick={stop}>Fechar câmera</button></div></>}{preview&&<><p className="summary-note" role="status">Foto pronta. Clique em Salvar cadastro para gravá-la.</p><img className="photo-preview" src={preview} alt="Prévia da fotografia"/><div className="photo-actions"><button className="button primary" type="button" disabled={disabled} onClick={()=>{onChange(preview);setPreview('');}}><Check size={18}/>Usar esta foto</button><button className="button secondary" type="button" disabled={disabled} onClick={()=>{setPreview('');void camera();}}><RotateCcw size={18}/>Refazer</button></div></>}<small className="summary-note">{kind==='material'?'A foto será associada a este equipamento ao salvar o cadastro.':'A foto será associada ao colaborador ao salvar o cadastro.'}</small></div>;
}
