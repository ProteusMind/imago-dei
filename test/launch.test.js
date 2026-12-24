import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {settings} from '../server.js'
import {engine} from '../lib/engine.js'
import {makeModel} from '../lib/model.js'
import {openArchive} from '../lib/store.js'
const opt={...settings({ENGINE_MODE:'active',ARCHIVE_ID:'public-01',DAILY_CALL_LIMIT:'1600'}),address:'a'}
const act=ctx=>({action:Object.keys(ctx.options)[0],say:'Read this before the next turn '+ctx.turn,value:'photo'})
test('private archive stays intact, no live lines or calls until activation, restart does not reset burst',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'imago-launch-'))
  const old=openArchive(dir,'genesis-01')
  old.commit({n:4839},[{actor:'mater',at:0,n:4839,en:'private'}],{n:4839,say:'private'})
  let db=openArchive(dir,opt.edition)
  t.after(()=>{old.close();db.close();rmSync(dir,{recursive:true})})
  let now=10,calls=0
  const run=active=>engine(db,{...opt,active},ctx=>{calls++;return act(ctx)},()=>now)
  const paused=run(false)
  now=3600000
  await paused.tick()
  const pre=paused.snapshot()
  assert.equal(pre.launchedAt,null)
  assert.equal(pre.count,0)
  assert.equal(calls,0)
  assert.equal(pre.photo.length,12)
  assert.match(pre.photo[5].en,/I erased her/)
  assert.equal(db.action(4839),null)
  assert.equal(old.action(4839).say,'private')
  assert.deepEqual(db.chapter(121),[])
  paused.stop()
  let app=run(true)
  const start=now
  for(let i=0;i<=24;i++){
    now=start+i*25000
    if(i===8){
      app.stop();db.close();db=openArchive(dir,opt.edition)
      app=run(true)
      assert.equal(app.snapshot().launchedAt,start)
      assert.ok(db.publicRemarks().length>0)
    }
    await app.tick()
    assert.equal(app.snapshot().count,i+1)
    now+=24999
    await app.tick()
    assert.equal(calls,i+1)
  }
  assert.equal(db.chapter(1)[0].n,1)
  now=start+659999;await app.tick();assert.equal(calls,25)
  now++;await app.tick();assert.equal(calls,26)
})
test('claims survive failed actions, batch once per turn, birth at 0.15 SOL without an extra model call',async t=>{
  const db=openArchive(null,opt.edition)
  t.after(()=>db.close())
  let now=100,seen=[]
  const run=()=>engine(db,opt,ctx=>{
    seen.push(ctx.creatorRewards)
    if(seen.length===1)throw Error('invalid_output')
    return act(ctx)
  },()=>now)
  const pay=(signature,lamports,who='a')=>db.sync(who,{},[{signature,lamports,at:now}])
  let app=run()
  pay('1',20000000);pay('1',20000000);pay('2',30000000);pay('3',500000000,'b')
  await app.tick()
  assert.equal(db.unreported('a').length,2)
  app.stop();now+=5000;app=run();await app.tick()
  assert.equal(seen[1].newSOL,'0.05')
  assert.equal(seen[1].remainingSOL,'0.10')
  assert.deepEqual(db.action(1).rewards.signatures,['1','2'])
  assert.equal(db.unreported('a').length,0)
  app.stop();now+=25000;app=run();await app.tick()
  assert.equal(seen[2].newClaims,0)
  assert.equal(db.action(2).rewards,undefined)
  pay('4',100000000);now++;await app.tick()
  assert.equal(db.action(3).action,'birth')
  assert.equal(seen.length,3)
  now+=24999;await app.tick()
  assert.equal(db.action(4).actor,'filius')
  assert.deepEqual(seen[3].unlocked,['Birth of Filius'])
  assert.equal(seen[3].totalSOL,'0.15')
  assert.deepEqual(db.action(4).rewards.signatures,['4'])
})
test('launch burst cannot bypass budget and steady pace adapts to headroom',async t=>{
  const db=openArchive(null,opt.edition)
  t.after(()=>db.close())
  let requests=0,now=0
  const options={...opt,limit:0,key:'test'}
  const app=engine(db,options,makeModel(db,options,()=>{requests++}),()=>now)
  await app.tick()
  assert.equal(requests,0)
  assert.equal(app.snapshot().status,'daily_limit')
  now=86400000
  const next=engine(db,{...opt,maxCalls:720},act,()=>now)
  await next.tick()
  assert.equal(db.load().nextCall-now,120000)
})
