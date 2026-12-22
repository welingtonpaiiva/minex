const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{DatabaseSync}=require('node:sqlite'),load=require('./load-ts.cjs');

function fixture(){
  const db=new DatabaseSync(':memory:');
  for(const name of ['schema.sql','002_operations.sql','003_quantities_photos.sql'])db.exec(fs.readFileSync(path.join(__dirname,'../backend/src/database',name),'utf8'));
  db.exec(`INSERT INTO usuarios(id,nome,matricula,senha_hash) VALUES(1,'Teste','OP','unused');
    INSERT INTO colaboradores(id,nome,matricula,nfc_id) VALUES(1,'Mesmo nome','001','000123'),(2,'Mesmo nome','002','000456');
    INSERT INTO acessos_mina(colaborador_id,entrada,operador_entrada_id) VALUES(1,'2026-12-22T10:00:00Z',1),(2,'2026-12-22T11:00:00Z',1);
    INSERT INTO movimentacoes(colaborador_id,colaborador_nome,colaborador_matricula,material_codigo,material_nome,operador_id,operador_nome,tipo) VALUES(1,'Mesmo nome','001','LM-1','Lanterna',1,'Teste','SAIDA'),(2,'Mesmo nome','002','LM-2','Lanterna',1,'Teste','SAIDA');`);
  const query=async(sql,params=[])=>db.prepare(sql).all(...params);
  const database={query,queryOne:async(sql,params)=>(await query(sql,params))[0]||null,databaseClient:'sqlite',lockRow:'',withTransaction:work=>work(query)};
  return{db,database};
}

test('NFC-selected IDs restrict both conformity and access history even when names are identical',async()=>{
  const f=fixture(),routes=new Map();
  const router={use(){},get(name,...handlers){routes.set(name,handlers.at(-1));},post(){},put(){}};
  const operational=load('backend/src/services/OperationalService.ts',{'../config/db':f.database});
  load('backend/src/routes/operationalRoutes.ts',{
    express:{Router:()=>router},'../config/db':f.database,'../services/OperationalService':operational,
    '../middlewares/authMiddleware':{authMiddleware(){},requireRole:()=>()=>{}},'../services/MonitoringService':{}
  });
  const get=(route,query)=>new Promise((resolve,reject)=>routes.get(route)({query},{json:resolve},reject));
  try{
    for(const route of ['/conformidade','/acessos/historico']){
      const selected=await get(route,{colaborador_id:'2'});assert.equal(selected.total,1);
      assert.equal(selected.items.length,1);assert.equal(selected.items[0].matricula,'002');
      assert.equal((await get(route,{})).total,2);
      await assert.rejects(get(route,{colaborador_id:'invalid'}));
    }
  }finally{f.db.close();}
});

test('movement history filters by the NFC owner ID without relying on a name match',async()=>{
  const f=fixture();try{
    const {HistoricoService}=load('backend/src/services/HistoricoService.ts',{'../config/db':f.database});
    const rows=await HistoricoService.listar({colaborador_id:2});assert.equal(rows.total,1);assert.deepEqual(rows.map(row=>row.colaborador_matricula),['002']);
  }finally{f.db.close();}
});

test('operational screens are visible to the same roles already authorized by the API',()=>{
  const {canAccessMaterialOperations}=load('frontend/src/components/ui.tsx',{
    react:{},'react/jsx-runtime':{},'lucide-react':{},'./MaterialPhoto':{},'../hooks/usePhoto':{}
  });
  for(const role of ['ADMINISTRADOR','SUPERVISOR','OPERADOR','OPERADOR_ESTOQUE'])assert.equal(canAccessMaterialOperations(role),true,role);
  for(const role of ['CONSULTA','CADASTRO'])assert.equal(canAccessMaterialOperations(role),false,role);
});
