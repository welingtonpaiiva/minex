const {test}=require('node:test'),assert=require('node:assert/strict'),load=require('./load-ts.cjs');
const {createScanQueue}=load('frontend/src/services/scanQueue.ts');
test('rapid consecutive readings are processed once in order, including after a failed reading',async()=>{
  const read=[],busy=[],errors=[];let resolve;
  const gate=new Promise(r=>{resolve=r;});
  const queue=createScanQueue(async code=>{read.push(code);if(code==='one')await gate;if(code==='bad')throw new Error('unknown');},value=>busy.push(value),error=>errors.push(error.message));
  for(const code of ['one','bad','two','three'])assert.equal(queue.enqueue(code),true);
  await Promise.resolve();assert.deepEqual(read,['one']);resolve();await queue.idle();
  assert.deepEqual(read,['one','bad','two','three']);assert.deepEqual(errors,['unknown']);assert.deepEqual(busy,[true,false]);queue.dispose();
});
test('leaving the collaborator aborts the active lookup and discards queued material codes',async()=>{
  let resolve,signal,calls=0;const gate=new Promise(r=>{resolve=r;});
  const queue=createScanQueue(async(_code,value)=>{calls++;signal=value;await gate;},()=>{},()=>{});
  queue.enqueue('one');queue.enqueue('two');await Promise.resolve();queue.dispose();assert.equal(signal.aborted,true);
  resolve();await queue.idle();assert.equal(calls,1);assert.equal(queue.enqueue('three'),false);
});
test('a full scan queue reports an actionable error instead of silently losing a reading',async()=>{
  let resolve;const gate=new Promise(r=>{resolve=r;});const errors=[];
  const queue=createScanQueue(async()=>gate,()=>{},error=>errors.push(error.message),1);
  queue.enqueue('one');await Promise.resolve();assert.equal(queue.enqueue('two'),true);assert.equal(queue.enqueue('three'),false);
  assert.match(errors[0],/fila/);resolve();await queue.idle();queue.dispose();
});
