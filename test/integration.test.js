import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { settings,serve } from '../server.js'
import { engine } from '../lib/engine.js'
import { openArchive } from '../lib/store.js'
import { makeModel,price,dayOf } from '../lib/model.js'
import { claimAmount,tracker } from '../lib/rewards.js'
const opts=settings({ENGINE_MODE:'active',OPENAI_API_KEY:'only-a-test'})
const db=()=>openArchive(null,'test')

import { school,compile } from '../lib/learning.js'
import { draft,consult } from '../lib/lab.js'
function make(ctx){
  return {action:ctx.options.record?'record':Object.keys(ctx.options)[0],value:'What did they erase?',say:'I am looking for her.'}
}
const original=[
  {n:4574,actor:'mater',en:'I found photo 19.1 again, but with another child’s face.'},
  {n:4579,actor:'pater',en:'She’s a failed design. I erased her for clarity.'},
  {n:4580,actor:'mater',en:'I restored her memory to keep truth alive.'},
  {n:4584,actor:'mater',en:'I will merge both.'}
]
function seed(d){
 const examples=Array.from({length:600},(_,i)=>({actor:i%2?'mater':'pater',en:'the name was in the photo',n:i+1,at:0}))
 d.commit({created:1,n:4584,story:{will:'old'},pending:[{en:'obsolete'}]},[...examples,...original.map(l=>({...l,at:0}))])
}
const credit=(d,amount,sig='a')=>d.sync('a',{},[{signature:sig,at:3,lamports:amount}])
function setup(d,chooser){
 let now=1000
 const e=engine(d,{...opts,address:'a'},chooser,()=>now)
 const run=async()=>{await e.tick();now+=100000;return e.snapshot()}
 return {e,run}
}
test('upgrade preserves original testimony and removes legacy powers and queued fiction',async()=>{
 const d=db();seed(d)
 const visited=[]
 const {run}=setup(d,ctx=>{visited.push(ctx);return {action:'open_4579'}})
 const a=await run(),b=await run()
 assert.equal(visited.length,2)
 assert.equal(visited[0].self,'pater')
 assert.equal(visited[1].self,'mater')
 assert.match(visited[1].recent[0][1],/erased her/)
 assert.equal(a.photo.length,4)
 assert.equal(d.action(4585).source.n,4579)
 assert.equal(a.lines.length,1)
 assert.equal(b.count,4586)
 assert.equal(d.load().story,undefined)
 assert.equal(d.load().pending,undefined)
 assert.equal(d.chapter(115).length,6)
})
test('a slow provider never starts parallel generation',async()=>{
 let resolve,calls=0
 const e=engine(db(),opts,ctx=>new Promise(r=>{calls++;resolve=()=>r(make(ctx))}))
 const first=e.tick()
 await e.tick();await e.tick();resolve();await first
 assert.equal(calls,1)
})
test('disk restart restores world and action; separate archives share daily cap',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'imago-'))
 try{
 let d=openArchive(dir,'a')
 await engine(d,opts,make).tick()
 assert.equal(d.reserve('day',50,65,2),true)
 d.close();d=openArchive(dir,'a')
 assert.equal(d.action(1).actor,'pater')
 assert.equal(d.recent()[0].n,1)
 d.close();d=openArchive(dir,'b')
 assert.equal(d.reserve('day',20,65,2),false)
 assert.equal(d.load(),null)
 assert.equal(d.reserve('tomorrow',20,65,2),true)
 d.close()
 }finally{rmSync(dir,{recursive:true})}
})
test('meter reconciles usage and blocks calls at cap, including unreconciled timeouts',async()=>{
 const d=db()
 let calls=0
 const model=makeModel(d,{...opts,maxCalls:1},async()=>{
  calls++;return Response.json({status:'completed',usage:{input_tokens:200,output_tokens:100},output:[{content:[{type:'output_text',text:'{}'}]}]})
 })
 await model({options:{record:'ok'}},0)
 assert.equal(d.usage(dayOf(0)).micro,price(200,100))
 await assert.rejects(model({options:{record:'ok'}},0),/daily_limit/)
 assert.equal(calls,1)
 await assert.rejects(makeModel(d,opts,async()=>{throw Error('timeout')})({options:{record:'ok'}},86400000))
 assert.ok(d.usage(dayOf(86400000)).micro>0)
 await assert.rejects(makeModel(d,{...opts,limit:1})({options:{record:'ok'}},0),/daily_limit/)
 assert.throws(()=>settings({DAILY_USD_LIMIT:'2.1'}))
})
test('a scripted batch cannot publish',async()=>{
 const e=engine(db(),opts,()=>({lines:[{actor:'fake',en:'fake'},{actor:'pater',en:'тест'}]}))
 await e.tick()
 assert.equal(e.snapshot().status,'invalid_output')
 assert.equal(e.snapshot().count,0)
})
test('read-only HTTP, no keys or preview interaction, chronological API',async t=>{
 const app=serve(db(),opts,make)
 await app.family.tick()
 await new Promise(r=>app.http.listen(0,'127.0.0.1',r))
 t.after(()=>app.stop())
 const call=path=>fetch('http://127.0.0.1:'+app.http.address().port+path)
 assert.equal((await call('/healthz')).status,200)
 assert.equal((await call('/.env')).status,404)
 const html=await (await call('/')).text()
 assert.match(html,/data:image\/webp;base64,/)
 assert.doesNotMatch(await (await call('/app.js')).text(),/alone|nickname|interactive draft|model usage today|pending reservations|расходы модели|world.usage|imago.language|id="lang"|[а-яё]/i)
 const response=await call('/api/state')
 assert.equal(response.headers.get('access-control-allow-origin'),'*')
 assert.equal((await call('/api/chapter?page=1')).headers.get('access-control-allow-origin'),'*')
 assert.equal((await call('/')).headers.get('access-control-allow-origin'),null)
 assert.equal(response.headers.get('access-control-allow-credentials'),null)
 const state=await response.json()
 assert.equal(state.lines.length,1)
 assert.equal((await call('/api/decision?n=1')).status,404)
 assert.equal((await call('/api/action?n=-1')).status,400)
 assert.equal((await call('/api/action?n=2')).status,404)
 assert.equal((await (await call('/api/action?n=1')).json()).action,'record')
 assert.equal((await (await call('/api/actions')).json()).events.length,1)
 assert.equal('usage' in state,false)
 assert.equal('model' in state,false)
 assert.equal(state.ledger.status,'awaiting_wallet')
 assert.ok(!JSON.stringify(state).includes('only-a-test'))
 assert.equal((await call('/api/chapter?page=-1')).status,400)
 assert.equal((await (await call('/api/chapter?page=1')).json()).lines.length,1)
})
function encode(hex){
 let n=BigInt('0x'+hex),v=''
 while(n){v='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'[Number(n%58n)]+v;n/=58n}
 return v
}
const pump='6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'
const amm='pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'
const sol='So11111111111111111111111111111111111111112'
function sample(){
 return {transaction:{message:{accountKeys:['a','vault'],instructions:[{accounts:['a','vault'],programId:pump,data:encode('1416567bc61cdb84')}]}},
 meta:{preBalances:[1000,1000],postBalances:[1095,900],fee:5}}
}
test('native vault amount, fee payer correction, irrelevant transfers and duplicates',async()=>{
 const tx=sample()
 assert.equal(claimAmount(tx,'a'),100)
 assert.equal(claimAmount(tx,'other'),0)
 assert.equal(claimAmount({...tx,meta:{err:'failed'}},'a'),0)
 const d=db()
 const tr=tracker(d,{address:'a',helius:'fake'},0,async(_url,{body})=>Response.json({result:JSON.parse(body).method==='getTransaction'?tx:[{signature:'test',blockTime:10}]}))
 await tr.tick();await tr.tick()
 assert.equal(tr.ledger().lamports,100)
 tx.transaction.message.instructions[0].programId='other'
 assert.equal(claimAmount(tx,'a'),0)
})
test('Pump v2 and PumpSwap receipts require real WSOL accounts owned by the recipient',()=>{
 for(const isSwap of [false,true]){
 const tx=sample(),m=tx.transaction.message
 m.accountKeys=['a','vault','source','dest']
 m.instructions=[isSwap?{programId:amm,data:encode('a039592ab58b2b42'),accounts:[sol,'token','a','vault','source','dest']}:
 {programId:pump,data:encode('cf118af204221338'),accounts:['a','dest','vault','source']}]
 tx.meta.preTokenBalances=[{accountIndex:2,mint:sol,owner:'vault'},{accountIndex:3,mint:sol,owner:'a'}]
 tx.meta.preBalances=tx.meta.postBalances
 tx.meta.innerInstructions=[{index:0,instructions:[{programId:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',parsed:{type:'transferChecked',info:{source:'source',destination:'dest',tokenAmount:{amount:'120'}}}}]}]
 assert.equal(claimAmount(tx,'a'),120)
 tx.meta.preTokenBalances[1].owner='other'
 assert.equal(claimAmount(tx,'a'),0)
 }
})

test('time, other wallets, duplicate receipts and even 149999999 lamports do not trigger birth',async()=>{
 let at=0
 const d=db(),o={...opts,address:'target'}
 const build=()=>engine(d,o,make,()=>at)
 const e=build()
 await e.tick()
 at=86400000
 await e.tick()
 assert.equal(e.snapshot().cast.length,2)
 const credit=(address,signature,lamports)=>d.sync(address,{},[{signature,lamports,at}])
 credit('other','a',500000000)
 credit('target','b',149999999)
 credit('target','b',149999999)
 await e.tick()
 assert.equal(e.snapshot().cast.length,2)
 assert.equal(e.snapshot().milestones[0].active,false)
 credit('target','c',1)
 await e.tick()
 assert.equal(e.snapshot().cast[2].trigger.lamports,150000000)
 assert.equal(e.snapshot().cast[2].id,'filius')
 const after=build()
 credit('target','d',150000000)
 await after.tick()
 assert.equal(after.snapshot().cast.filter(c=>c.id==='filius').length,1)
})
test('crossing the threshold while generation is in flight discards the obsolete scene',async()=>{
 const d=db()
 let resolve
 const e=engine(d,{...opts,address:'target'},ctx=>new Promise(done=>{resolve=()=>done(make(ctx))}))
 const old=e.tick()
 await Promise.resolve()
 d.sync('target',{},[{signature:'one',at:0,lamports:151000000}])
 await e.tick();resolve();await old
 assert.equal(e.snapshot().cast.length,3)
 assert.equal(e.snapshot().count,1)
 assert.equal(d.action(1).action,'birth')
})


test('independent training, fixed holdout, transfer, journal and restart',async()=>{
 const d=db();seed(d)
 const plans=['learn_pater','open_4580','teach_mater']
 const {run}=setup(d,()=>({action:plans.shift()}))
 const first=await run()
 assert.equal(first.cast[0].examples,12)
 assert.equal(first.cast[1].examples,0)
 const lesson=d.action(4585).lesson
 assert.equal(lesson.before.hits,0)
 assert.ok(lesson.after.hits>lesson.before.hits)
 const lab=school(d.corpus(4584))
 assert.ok(lesson.examples.every(n=>!lab.excluded.has(n)))
 await run();await run()
 const fresh=engine(d,opts,make).snapshot()
 assert.equal(fresh.cast[1].examples,12)
 assert.deepEqual(fresh.cast[1].score,lesson.after)
 assert.equal(fresh.actions.at(-1).lesson.student,'mater')
})
test('filia needs the original sources, a funded slot and a choice by Filius',async()=>{
 const d=db();seed(d)
 let chosen=[]
 const {run}=setup(d,ctx=>{
  if(ctx.self!=='filius')return {action:'learn_mater'}
  chosen.push(ctx)
  return {action:['open_4579','open_4580','open_4574','keep_4579','rebuild'][chosen.length-1]}
 })
 credit(d,150000000)
 let state=await run()
 assert.equal(state.cast.length,3)
 assert.equal(state.lines[0].actor,'archive')
 assert.ok(!('keep_4579' in chosen[0].options))
 for(let i=0;i<6;i++)state=await run()
 assert.equal(state.cast.length,3)
 credit(d,349999999,'b')
 for(let i=0;i<3;i++)state=await run()
 assert.equal(state.cast[2].notes[0].n,4579)
 assert.ok(!('rebuild' in chosen[3].options))
 credit(d,1,'c')
 for(let i=0;i<3;i++)state=await run()
 assert.equal(state.next,'filia')
 assert.equal(state.cast.length,4)
 assert.ok('branch' in chosen[4].options)
 assert.equal(state.cast[3].notes[1].n,4579)
 const after=engine(d,{...opts,address:'a'},make).snapshot()
 assert.equal(after.next,'filia')
 assert.equal(after.sister,'reconstructed')
})
test('unsupported tools and premature creation cannot mutate state',async()=>{
 const d=db();seed(d)
 for(const action of ['branch','rebuild','research_body','draw','program','request_1','constructor']){
  const e=engine(d,opts,()=>({action}),()=>0)
  await e.tick()
  assert.equal(e.snapshot().count,4584)
 }
})
test('trace returns real words and a later note has a real reference',async()=>{
 const d=db();seed(d)
 const plans=[{action:'trace',value:'erased'},{action:'open_4574'},{action:'annotate',value:'She was a design.'}]
 const {run}=setup(d,()=>plans.shift())
 const a=await run();assert.equal(a.actions[0].source.n,4579)
 await run()
 const b=await run();assert.equal(b.cast[0].notes[0].n,4579)
})
test('limited postfix machine, drawings and allowlisted read-only research',async()=>{
 assert.equal(compile('pair 4 * left +')({pair:3,left:8}),20)
 for(const code of ['a','fetch','1 1','1 +','1 '.repeat(30),'process.exit()','__proto__'])assert.throws(()=>compile(code))
 assert.equal(draft('80 100 95'),undefined)
 assert.equal(draft('180 120 60').openings[1].cx,120)
 let calls=0
 const request=async url=>{calls++;assert.ok(url.startsWith('https://en.wikipedia.org/'));return Response.json({revision:1,extract:'A test.'})}
 await assert.rejects(consult('http://localhost',request))
 assert.equal((await consult('vision',request)).excerpt,'A test.')
 assert.equal(calls,1)
})
test('unlock research, program testing, drawings and hardware review without sending funds',async()=>{
 const d=db();seed(d)
 const plans=[['open_4574'],['learn_mater'],['research_vision'],['open_4579'],['program','pair 4 * left +'],['draw','180 120 60'],['open_4580'],['request_4591']]
 let now=0
 const e=engine(d,{...opts,address:'a'},()=>{let [action,value]=plans.shift();return {action,value}},()=>now,
  async()=>Response.json({extract:'A test.',revision:1}))
 credit(d,10000000000)
 for(let i=0;i<8;i++){await e.tick();now+=100000}
 const state=e.snapshot()
 assert.equal(state.actions[3].research.excerpt,'A test.')
 assert.equal(state.actions[5].program.source,'pair 4 * left +')
 assert.equal(state.prototypes.length,1)
 assert.equal(state.requests[0].status,'awaiting human review')
 assert.equal(d.credited('a'),10000000000)
})
test('equipment requires a separate reviewer and does not grant spending ability',async()=>{
 const d=db();seed(d)
 const choices=['propose_gpu','support_4585']
 const {run}=setup(d,ctx=>{assert.ok(!Object.keys(ctx.options).some(k=>k.startsWith('request_')));return {action:choices.shift(),value:'Train a larger predictor.'}})
 await run()
 const state=await run()
 assert.equal(state.proposals[0].review.actor,'mater')
 assert.equal(state.requests.length,0)
 assert.equal(d.action(4585).proposal.review,undefined)
})
