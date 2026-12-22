const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite'),{AsyncLocalStorage}=require('node:async_hooks');
const sharp=require(require.resolve('sharp',{paths:[path.resolve(__dirname,'../backend'),__dirname]})),load=require('./load-ts.cjs');
const image=async color=>'data:image/jpeg;base64,'+(await sharp({create:{width:64,height:48,channels:3,background:color}}).jpeg().toBuffer()).toString('base64');

function fixture(){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'minex-photo-persistence-')),file=path.join(folder,'test.db');
  let db=new DatabaseSync(file),failContents=false,queue=Promise.resolve();const context=new AsyncLocalStorage();
  db.exec('PRAGMA foreign_keys=ON');
  for(const name of ['schema.sql','002_operations.sql','003_quantities_photos.sql','005_photo_storage.sql'])db.exec(fs.readFileSync(path.join(__dirname,'../backend/src/database',name),'utf8'));
  for(const [name,type]of [['empresa',"TEXT DEFAULT ''"],['turma',"TEXT DEFAULT ''"],['brigadista','INTEGER DEFAULT 0'],['brigada_especialidade',"TEXT DEFAULT ''"],['brigada_validade','TEXT']])db.exec(`ALTER TABLE colaboradores ADD COLUMN ${name} ${type}`);
  db.exec("INSERT INTO usuarios(id,nome,matricula,senha_hash,nivel_acesso) VALUES(1,'Teste','OP','unused','ADMINISTRADOR'); INSERT INTO colaboradores(id,nome,matricula) VALUES(1,'Antes','001'),(2,'Outra pessoa','002');");
  const query=async(sql,params=[])=>{
    if(failContents&&/^INSERT INTO foto_conteudos/i.test(sql))throw new Error('Falha de gravação simulada');
    const statement=db.prepare(sql);
    if(/^\s*(SELECT|PRAGMA)/i.test(sql))return statement.all(...params);
    const result=statement.run(...params);return[{id:Number(result.lastInsertRowid),changes:result.changes}];
  };
  const database={query,queryOne:async(sql,params)=>(await query(sql,params))[0]||null,lockRow:'',databaseClient:'sqlite',
    async withTransaction(work){
      if(context.getStore())return work(query);
      const previous=queue;let release;queue=new Promise(resolve=>{release=resolve;});await previous;db.exec('BEGIN IMMEDIATE');
      try{const result=await context.run(true,()=>work(query));db.exec('COMMIT');return result;}
      catch(error){db.exec('ROLLBACK');throw error;}finally{release();}
    }};
  const operational={id(value){const n=Number(value);if(!Number.isSafeInteger(n)||n<1)throw new Error('ID inválido');return n;},text(value){if(typeof value!=='string')throw new Error('Texto inválido');return value.trim();},
    audit:(user,action,entity,ref,details,execute=query)=>execute('INSERT INTO auditoria(usuario_id,acao,entidade,referencia_id,detalhes,data_hora) VALUES(?,?,?,?,?,?)',[user,action,entity,ref,JSON.stringify(details),new Date().toISOString()])};
  const deps={'../config/db':database,'./OperationalService':operational,'../services/OperationalService':operational};
  const photos=load('backend/src/services/CollaboratorPhotoService.ts',deps);
  const {ColaboradorService}=load('backend/src/services/ColaboradorService.ts',{...deps,'./CollaboratorMonitoringFields':{monitoringFields:(value,old={})=>({empresa:value.empresa??old.empresa??'',turma:value.turma??old.turma??'',brigadista:value.brigadista??old.brigadista??0,brigada_especialidade:value.brigada_especialidade??old.brigada_especialidade??'',brigada_validade:value.brigada_validade??old.brigada_validade??null})}});
  const {ColaboradorController:controller}=load('backend/src/controllers/ColaboradorController.ts',{...deps,'../services/ColaboradorService':{ColaboradorService},'../services/CollaboratorPhotoService':photos});
  const {readPhoto}=load('backend/src/services/PhotoStorage.ts',deps);
  return{photos,readPhoto,controller,query:database.queryOne,fail(){failContents=true;},reopen(){db.close();db=new DatabaseSync(file);},
    close(){db.close();if(path.dirname(folder)===path.resolve(os.tmpdir())&&path.basename(folder).startsWith('minex-photo-persistence-'))fs.rmSync(folder,{recursive:true});}};
}
function response(){return{statusCode:200,status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}};}

test('photo bytes and collaborator reference survive closing/reopening the database without uploads on disk',async()=>{
  const f=fixture();try{
    const saved=await f.photos.saveCollaboratorPhoto(1,await image('#804040'),1);
    const filename=saved.foto_url.split('/').pop();f.reopen();
    assert.equal((await f.query('SELECT foto_url FROM colaboradores WHERE id=1')).foto_url,saved.foto_url);
    const bytes=await f.readPhoto(filename);assert.equal((await sharp(bytes).metadata()).width,64);
    assert.equal((await f.query('SELECT COUNT(*) AS n FROM foto_conteudos')).n,1);
  }finally{f.close();}
});
test('repeated same-person uploads reuse persisted contents and replacing the photo updates the reference',async()=>{
  const f=fixture();try{
    const first=await image('#804040'),results=await Promise.all([f.photos.saveCollaboratorPhoto(1,first,1),f.photos.saveCollaboratorPhoto(1,first,1)]);
    assert.equal(results[0].foto_url,results[1].foto_url);assert.equal((await f.query('SELECT COUNT(*) AS n FROM fotos')).n,1);
    const next=await f.photos.saveCollaboratorPhoto(1,await image('#204060'),1);assert.notEqual(next.foto_url,results[0].foto_url);
    assert.equal((await f.query('SELECT foto_url FROM colaboradores WHERE id=1')).foto_url,next.foto_url);
    await assert.rejects(f.photos.saveCollaboratorPhoto(2,first,1),/outro colaborador/);
    assert.equal((await f.query('SELECT foto_url FROM colaboradores WHERE id=2')).foto_url,'');
  }finally{f.close();}
});
test('saving a new collaborator and photo commits both in the same request',async()=>{
  const f=fixture();try{
    const res=response();await f.controller.criar({body:{nome:'Nova pessoa',matricula:'003',imagem:await image('#305070')},user:{id:1}},res);
    assert.equal(res.statusCode,201);assert.ok(res.body.id);assert.match(res.body.foto_url,/^\/api\/fotos\//);
    f.reopen();assert.equal((await f.query('SELECT foto_url FROM colaboradores WHERE id=?',[res.body.id])).foto_url,res.body.foto_url);
    assert.ok((await f.readPhoto(res.body.foto_url.split('/').pop())).length);
  }finally{f.close();}
});
test('a failed photo write rolls back collaborator edits and does not report success',async()=>{
  const f=fixture();try{
    const original=await f.photos.saveCollaboratorPhoto(1,await image('#804040'),1);f.fail();
    const res=response();await f.controller.editar({params:{id:'1'},body:{nome:'Depois',imagem:await image('#204060')},user:{id:1}},res);
    assert.equal(res.statusCode,400);assert.match(res.body.error,/simulada/);
    assert.equal((await f.query('SELECT nome FROM colaboradores WHERE id=1')).nome,'Antes');
    assert.equal((await f.query('SELECT foto_url FROM colaboradores WHERE id=1')).foto_url,original.foto_url);
    assert.equal((await f.query('SELECT COUNT(*) AS n FROM fotos')).n,1);
  }finally{f.close();}
});
test('invalid photo also rolls back creation rather than leaving a saved record without its image',async()=>{
  const f=fixture();try{
    const res=response();await f.controller.criar({body:{nome:'Não salvar',matricula:'003',imagem:'invalid'},user:{id:1}},res);
    assert.equal(res.statusCode,400);assert.equal((await f.query("SELECT COUNT(*) AS n FROM colaboradores WHERE matricula='003'")).n,0);
  }finally{f.close();}
});
