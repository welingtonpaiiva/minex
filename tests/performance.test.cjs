const { test } = require('node:test'), assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const load = require('./load-ts.cjs');
const { createRequestRunner } = load('frontend/src/services/requestRunner.ts');
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

test('refreshes during a slow request coalesce into one trailing request', async () => {
  const gates = [deferred(), deferred()]; let calls = 0, active = 0, peak = 0;
  const runner = createRequestRunner(async () => { const index = calls++; peak = Math.max(peak, ++active); await gates[index].promise; active--; });
  const result = runner.run(); await Promise.resolve();
  for (let i = 0; i < 20; i++) runner.run();
  assert.equal(calls, 1); gates[0].resolve(); await new Promise(setImmediate);
  assert.equal(calls, 2); gates[1].resolve(); await result;
  assert.equal(peak, 1); runner.dispose();
});
test('leaving a view aborts HTTP and discards its queued refresh', async () => {
  const gate = deferred(); let calls = 0, signal;
  const runner = createRequestRunner(async value => { calls++; signal = value; await gate.promise; });
  const result = runner.run(); await Promise.resolve(); runner.run(); runner.dispose();
  assert.equal(signal.aborted, true); gate.resolve(); await result; await runner.run(); assert.equal(calls, 1);
});

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE colaboradores(id INTEGER PRIMARY KEY,nome TEXT,matricula TEXT,nfc_id TEXT,setor TEXT,status TEXT);
    INSERT INTO colaboradores VALUES(1,'Enzo','001','000123','TI','ATIVO'),(2,'Enzo','002','456','Mina','INATIVO'),(3,'Ana','003',NULL,'TI','ATIVO');
    CREATE TABLE categorias(id INTEGER PRIMARY KEY,nome TEXT); INSERT INTO categorias VALUES(1,'Lanternas');
    CREATE TABLE materiais(id INTEGER PRIMARY KEY,nome TEXT,codigo_interno TEXT,codigo_barras TEXT,patrimonio TEXT,categoria_id INTEGER,tipo_controle TEXT,status TEXT);
    INSERT INTO materiais VALUES(1,'Lanterna','LM-1','101','MINA',1,'INDIVIDUAL','DISPONIVEL'),(2,'Lanterna','LM-2','102','MINA',1,'INDIVIDUAL','EM_USO'),(3,'Lanterna','LM-3','103','MINA',1,'INDIVIDUAL','INATIVO'),(4,'Radio','RP-1','104','MINA',NULL,'INDIVIDUAL','DISPONIVEL'),(5,'Luvas','LV-1','105','MINA',NULL,'QUANTIDADE','DISPONIVEL');
    CREATE TABLE emprestimos(id INTEGER PRIMARY KEY,material_id INTEGER,colaborador_id INTEGER,data_hora_saida TEXT);
    INSERT INTO emprestimos VALUES(1,2,1,'2026-12-22T12:00:00Z');`);
  let calls = 0;
  const query = async (sql, params = []) => { calls++; return db.prepare(sql).all(...params); };
  return { db, query, queryOne: async (sql, params) => (await query(sql, params))[0] || null, databaseClient: 'sqlite', calls: () => calls };
}
test('simple collaborator pagination counts the same filters and can select the exact NFC owner', async () => {
  const database = fixture();
  try {
    const { ColaboradorService: service } = load('backend/src/services/ColaboradorService.ts', {
      '../config/db': database, './CollaboratorMonitoringFields': {}
    });
    assert.equal(await service.contar('Enzo'), 2);
    assert.deepEqual((await service.listar('Enzo', undefined, 1, 1)).map(p => p.id), [2]);
    assert.equal(await service.contar('', undefined, 1), 1);
    assert.deepEqual((await service.listar('', undefined, 30, 0, 1)).map(p => p.matricula), ['001']);
    assert.equal((await service.buscarPorNfc('000123')).id, 1);
    assert.equal((await service.buscarPorNfc('0000456')).id, 2);
    assert.equal(await service.contar('Enzo', 'ATIVO'), 1);
  } finally { database.db.close(); }
});
test('stock totals, category filters and inactive visibility remain consistent with three queries', async () => {
  const database = fixture(); let handler;
  const router = { use() {}, get(_path, fn) { handler = fn; } };
  load('backend/src/routes/stockRoutes.ts', {
    express: { Router: () => router }, '../config/db': database,
    '../middlewares/authMiddleware': { authMiddleware() {} },
    '../services/OperationalService': { id: value=>Number(value), pagination: q => ({page: 1,limit: Number(q.limit)||30,offset: 0}) }
  });
  async function request(query) {
    let result; const start = database.calls();
    await handler({query}, { json(data) { result = data; } }, error => { throw error; });
    assert.equal(database.calls()-start,3); return result;
  }
  try {
    let result = await request({status:'DISPONIVEL',limit:1});
    assert.equal(result.total,2); assert.equal(result.items.length,1); assert.equal(result.contadores.EM_USO,1);
    assert.equal((await request({categoria_id:'1'})).total,2);
    assert.equal((await request({categoria_id:'sem-categoria'})).total,1);
    assert.equal((await request({busca:'Enzo'})).total,1);
    assert.deepEqual((await request({colaborador_id:'1'})).items.map(item=>item.id),[2]);
    assert.equal((await request({colaborador_id:'2'})).total,0);
    assert.equal((await request({status:'INATIVO'})).total,1);
    assert.equal((await request({})).total,3);
  } finally { database.db.close(); }
});
