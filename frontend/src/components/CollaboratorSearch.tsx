import { useState } from 'react';
import { Search, Wifi, X } from 'lucide-react';
import { Colaborador } from '../types';
import { NfcReaderModal } from './NfcReaderModal';

export function CollaboratorSearch({ value, onChange, onIdentify, label = 'Pesquisar colaborador', placeholder = 'Nome ou matrícula', disabled = false }: {
  value: string; onChange: (text: string) => void;
  onIdentify: (person: Colaborador, nfcId: string) => void | Promise<void>;
  label?: string; placeholder?: string; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return <div className="collaborator-search">
    <div className="search-field search"><Search aria-hidden="true"/>
      <input aria-label={label} placeholder={placeholder} value={value} disabled={disabled} autoComplete="off"
        onChange={event => onChange(event.target.value)}/>
    </div>
    <button type="button" className="button secondary" disabled={disabled} onClick={() => setOpen(true)}><Wifi size={18}/>Pesquisar por crachá</button>
    {value && <button type="button" className="button icon secondary" aria-label="Limpar pesquisa de colaborador" disabled={disabled} onClick={() => onChange('')}><X size={17}/></button>}
    <NfcReaderModal isOpen={open} onClose={() => setOpen(false)} nfcOnly title="PESQUISAR COLABORADOR - APROXIME O CRACHÁ"
      subtitle="Aproxime o crachá para localizar o cadastro deste colaborador."
      onNfcRead={async (code, person) => { if (!person) return; await onIdentify(person, code); setOpen(false); }}/>
  </div>;
}
