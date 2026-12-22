const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite'),{AsyncLocalStorage}=require('node:async_hooks');
const load=require('./load-ts.cjs');
function fixture(){
  const db=new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  for(const file of ['schema.sql','002_operations.sql'])db.exec(fs.readFileSync(path.join(__dirname,'../backend/src/database',file),'utf8'));
  db.exec(`INSERT INTO usuarios(id,nome,matricula,senha_hash) VALUES(1,'Operador','OP','unused');
    INSERT INTO colaboradores(id,nome,matricula) VALUES(1,'Pessoa um','001'),(2,'Pessoa dois','002');`);
  const codes=Array.from({length:20},(_,i)=>'LM-'+(i+1));
  for(const code of codes)db.prepare('INSERT INTO materiais(nome,codigo_interno,codigo_barras) VALUES(?,?,?)').run('Lanterna',code,code);
  const context=new AsyncLocalStorage();let queue=Promise.resolve(),reads=0;
  const query=async(sql,params=[])=>{
    const statement=db.prepare(sql);
    if(/^\s*SELECT/i.test(sql)){reads++;return statement.all(...params);}
    const result=statement.run(...params);return[{id:Number(result.lastInsertRowid),changes:result.changes}];
  };
  const database={query,queryOne:async(sql,params)=>(await query(sql,params))[0]||null,lockRow:'',
    async withTransaction(work){
      if(context.getStore())return work(query);
      const previous=queue;let release;queue=new Promise(resolve=>{release=resolve;});await previous;
      db.exec('BEGIN IMMEDIATE');
      try{const result=await context.run(true,()=>work(query));db.exec('COMMIT');return result;}
      catch(error){db.exec('ROLLBACK');throw error;}finally{release();}
    }};
  const operational={id:value=>{assert.ok(Number(value)>0);return Number(value);},text:value=>{assert.equal(typeof value,'string');assert.ok(value.trim());return value.trim();},
    audit:(user,action,entity,ref,details,execute=query)=>execute('INSERT INTO auditoria(usuario_id,acao,entidade,referencia_id,detalhes,data_hora) VALUES(?,?,?,?,?,?)',[user,action,entity,ref,JSON.stringify(details),new Date().toISOString()])};
  const {EmprestimoService:service}=load('backend/src/services/EmprestimoService.ts',{'../config/db':database,'./OperationalService':operational});
  const withdraw=(items=codes,person=1,key=crypto.randomUUID())=>service.realizarSaida({colaboradorId:person,operadorId:1,materiaisCodigos:items,requestId:key});
  const giveBack=(items=codes,person=1,condition='APTO',key=crypto.randomUUID())=>service.realizarEntrada({colaboradorId:person,operadorId:1,materiaisCodigos:items,condicao:condition,requestId:key});
  return{db,service,codes,withdraw,giveBack,reads:()=>reads};
}
test('twenty-item withdrawal and return use bounded reads and keep one history per item',async()=>{
  const f=fixture();try{
    let start=f.reads();assert.equal((await f.withdraw()).materiaisCount,20);assert.equal(f.reads()-start,6);
    start=f.reads();assert.equal((await f.giveBack()).materiaisCount,20);assert.equal(f.reads()-start,7);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM emprestimos').get().n,0);
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM materiais WHERE status='DISPONIVEL'").get().n,20);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM movimentacoes').get().n,40);
  }finally{f.db.close();}
});
test('concurrent retries share the saved outcome and never duplicate a withdrawal or return',async()=>{
  const f=fixture();try{
    const key='withdraw-once';const results=await Promise.all([f.withdraw(['LM-1'],1,key),f.withdraw(['LM-1'],1,key)]);
    assert.deepEqual(results[0],results[1]);
    const returns=await Promise.all([f.giveBack(['LM-1'],1,'APTO','return-once'),f.giveBack(['LM-1'],1,'APTO','return-once')]);assert.deepEqual(returns[0],returns[1]);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM movimentacoes').get().n,2);
    await assert.rejects(f.withdraw(['LM-2'],1,key),/Identificador/);
  }finally{f.db.close();}
});
test('failure after a valid item rolls back stock, loans and history for the entire request',async()=>{
  const f=fixture();try{
    await assert.rejects(f.withdraw(['LM-1','MISSING']));
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM emprestimos').get().n,0);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM movimentacoes').get().n,0);
    await f.withdraw(['LM-1'],1);await f.withdraw(['LM-2'],2);
    await assert.rejects(f.giveBack(['LM-1','LM-2'],1));
    assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM emprestimos').get().n,2);
    assert.equal(f.db.prepare("SELECT status FROM materiais WHERE codigo_interno='LM-1'").get().status,'EM_USO');
  }finally{f.db.close();}
});
test('return conditions and requested output order are preserved',async()=>{
  const f=fixture();try{
    assert.deepEqual((await f.withdraw(['LM-2','LM-1'])).materiais.map(m=>m.codigo_interno),['LM-2','LM-1']);
    await f.giveBack(['LM-2'],1,'CONFERENCIA');await f.giveBack(['LM-1'],1,'DANIFICADO');
    assert.equal(f.db.prepare("SELECT status FROM materiais WHERE codigo_interno='LM-2'").get().status,'AGUARDANDO_CONFERENCIA');
    assert.equal(f.db.prepare("SELECT status FROM materiais WHERE codigo_interno='LM-1'").get().status,'MANUTENCAO');
  }finally{f.db.close();}
});
