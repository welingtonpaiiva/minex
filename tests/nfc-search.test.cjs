const { test } = require('node:test'), assert = require('node:assert/strict');
const load = require('./load-ts.cjs');

test('the NFC search passes the exact person ID and reading without writing a movement', async () => {
  let selected, text; const jsx = (type, props) => ({type,props});
  const {CollaboratorSearch}=load('frontend/src/components/CollaboratorSearch.tsx',{
    react:{useState:()=>[true,()=>{}]},'react/jsx-runtime':{jsx,jsxs:jsx},
    'lucide-react':{}, './NfcReaderModal':{NfcReaderModal:'nfc-modal'}
  });
  const tree=CollaboratorSearch({value:'Enzo',onChange:value=>{text=value;},onIdentify:(person,code)=>{selected={id:person.id,code};}});
  function elements(node){return !node||typeof node!=='object'?[]:[node,...[node.props?.children].flat().flatMap(elements)];}
  const nodes=elements(tree), modal=nodes.find(node=>node.type==='nfc-modal');
  assert.equal(modal.props.nfcOnly,true);
  await modal.props.onNfcRead('000123',{id:27,nome:'Enzo',matricula:'different'});
  assert.deepEqual(selected,{id:27,code:'000123'});
  nodes.find(node=>node.type==='input').props.onChange({target:{value:'Ana'}}); assert.equal(text,'Ana');
});

test('NFC capture supports Enter, Tab and pause inside its modal and excludes the parent material scanner', async () => {
  const previous={window:global.window,document:global.document,HTMLElement:global.HTMLElement};
  const listeners=[], cleanups=[], reads=[], parentReads=[];
  class Element { closest(){return null;} }
  const dialog=new Element(); dialog.contains=value=>value===dialog;
  global.HTMLElement=Element;
  global.document={querySelectorAll:()=>[dialog],activeElement:dialog};
  global.window={addEventListener:(event,fn)=>{if(event==='keydown')listeners.push(fn);},removeEventListener(){}};
  try {
    const {useBarcodeScanner}=load('frontend/src/hooks/useBarcodeScanner.ts',{
      react:{useRef:value=>({current:value}),useLayoutEffect:fn=>cleanups.push(fn())}
    });
    useBarcodeScanner({onRead:value=>parentReads.push(value)});
    useBarcodeScanner({scopeRef:{current:dialog},inputRef:{current:null},onRead:value=>reads.push(value)});
    const key=value=>{const event={key:value,target:dialog,preventDefault(){this.defaultPrevented=true;},stopPropagation(){}};for(const listener of listeners)listener(event);};
    for(const code of ['000123','000456']){for(const value of code)key(value);key(code==='000123'?'Enter':'Tab');}
    for(const value of '000789')key(value);
    await new Promise(resolve=>setTimeout(resolve,220));
    assert.deepEqual(reads,['000123','000456','000789']); assert.deepEqual(parentReads,[]);
  } finally {for(const cleanup of cleanups)cleanup();Object.assign(global,previous);}
});
