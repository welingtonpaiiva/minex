const {test}=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const jsx=(type,props)=>({type,props});
const elements=node=>!node||typeof node!=='object'?[]:[node,...[node.props?.children].flat().flatMap(elements)];
const sample='data:image/jpeg;base64,ready-to-save';

test('selecting a photo stages it for Save without requiring the extra Use this photo click',async()=>{
  const previous={document:global.document,createImageBitmap:global.createImageBitmap};let staged,finished;
  const busy=[],done=new Promise(resolve=>{finished=resolve;});
  global.document={createElement:()=>({getContext:()=>({fillRect(){},drawImage(){}}),toDataURL:()=>sample})};
  global.createImageBitmap=async()=>({width:128,height:96,close(){}});
  try{
    const {PhotoCapture}=load('frontend/src/components/PhotoCapture.tsx',{
      react:{useState:value=>[value,()=>{}],useRef:value=>({current:value}),useEffect:fn=>{fn();}},
      'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':{},'./ui':{Avatar:'avatar',Notice:'notice'},'./MaterialPhoto':{MaterialPhoto:'material-photo'}
    });
    const tree=PhotoCapture({name:'Pessoa',onChange:value=>{staged=value;},onBusyChange:value=>{busy.push(value);if(!value)finished();}});
    elements(tree).find(node=>node.type==='input'&&node.props.type==='file').props.onChange({target:{files:[{type:'image/jpeg',size:300}]}});
    await done;assert.equal(staged,sample);assert.deepEqual(busy,[true,false]);
  }finally{Object.assign(global,previous);}
});

function registration(photoBusy=false){
  const calls=[];const states={3:{id:1,nome:'Pessoa',matricula:'001',status:'ATIVO'},7:sample,8:photoBusy};let index=0;
  const deps={react:{Fragment:'fragment',useState:value=>{const i=index++;return[i in states?states[i]:value,next=>{states[i]=next;}];},useRef:value=>({current:value})},
    'react/jsx-runtime':{jsx,jsxs:jsx},'lucide-react':{},
    '../services/api':{api:{async put(url,payload){calls.push({method:'put',url,payload});return{data:{id:1,foto_url:'/api/fotos/new.jpg'}};},async post(){throw new Error('Unexpected separate photo request');}}},
    '../hooks/useResource':{useResource:(_url,_params,initial)=>({data:initial,error:'',loading:false}),notifyChange(){}},
    '../hooks/useScanInputRecovery':{useScanInputRecovery:()=>()=>{}},
    '../components/ui':{canRegister:()=>true,errorMessage:error=>error.message},
    '../services/materialLabels':{}};
  for(const [file,names]of Object.entries({CollaboratorSearch:['CollaboratorSearch'],MaterialPhoto:['MaterialPhoto'],PhotoCapture:['PhotoCapture'],NfcReaderModal:['NfcReaderModal'],MaterialCategories:['MaterialCategories','MaterialCategoryRow'],MaterialBatchModal:['MaterialBatchModal','MaterialPatrimonyModal'],BarcodeInput:['BarcodeInput'],MaterialBarcodeModal:['MaterialBarcodeModal'],CollaboratorMonitoringForm:['CollaboratorMonitoringForm']}))deps['../components/'+file]=Object.fromEntries(names.map(name=>[name,name]));
  const {Cadastro}=load('frontend/src/pages/Cadastro.tsx',deps);
  const tree=Cadastro({user:{id:1,nivel_acesso:'ADMINISTRADOR'}});
  return{tree,calls,states};
}
test('Save sends the image together with collaborator metadata in one request',async()=>{
  const f=registration();const form=elements(f.tree).find(node=>node.type==='form');assert.ok(form);
  await form.props.onSubmit({preventDefault(){}});
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].url,'/colaboradores/1');assert.equal(f.calls[0].payload.imagem,sample);
  assert.equal('foto_url' in f.calls[0].payload,false);assert.equal(f.states[3],null);
});
test('Save is disabled and guarded while photo preparation is still running',async()=>{
  const f=registration(true),nodes=elements(f.tree),form=nodes.find(node=>node.type==='form');
  const save=nodes.find(node=>node.type==='button'&&node.props.children==='Preparando foto.');assert.equal(save.props.disabled,true);
  await form.props.onSubmit({preventDefault(){}});assert.equal(f.calls.length,0);
});
