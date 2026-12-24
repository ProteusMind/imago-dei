import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'
import { openArchive } from './lib/store.js'
import { makeModel, MODEL } from './lib/model.js'
import { engine } from './lib/engine.js'
import { isKey, tracker } from './lib/rewards.js'

export function settings(e) {
  function integer(name,fallback,min,max) {
    const v=Number(e[name]??fallback)
    if(!Number.isSafeInteger(v)||v<min||v>max)throw Error('Check '+name)
    return v
  }
  if(e.OPENAI_MODEL&&e.OPENAI_MODEL!==MODEL)throw Error('Model has no verified price configuration')
  const address=e.CREATOR_WALLET||'', mint=e.MINT||'', handle=e.X_HANDLE?.replace(/^@/,'')||''
  if((address&&!isKey(address))||(mint&&!isKey(mint))||(handle&&!/^[a-zA-Z0-9_]{1,15}$/.test(handle)))throw Error('Invalid public address or handle')
  const limit=Math.floor(1e6*Number(e.DAILY_USD_LIMIT??2))
  if(!Number.isSafeInteger(limit)||limit<0||limit>2000000)throw Error('Invalid DAILY_USD_LIMIT')
  return {address,mint,handle,limit,edition:e.ARCHIVE_ID||'test-01',active:e.ENGINE_MODE==='active',
    helius:e.HELIUS_API_KEY,key:e.OPENAI_API_KEY,delay:integer('TURN_SECONDS',7,5,3600)*1000,
    maxCalls:integer('DAILY_CALL_LIMIT',1400,0,1600),step:integer('CAPACITY_STEP_LAMPORTS',1e9,1,1e15)}
}

export function serve(db,options,model=makeModel(db,options)){
  const family=engine(db,options,model)
  const rewards=tracker(db,options,family.snapshot().created)
  const files=new Map()
  for(const path of ['/','/app.js']){
    const data=readFileSync(new URL('public'+(path==='/'?'/index.html':path),import.meta.url))
    files.set(path,{data,zip:gzipSync(data),type:path==='/'?'text/html':'text/javascript'})
  }
  const http=createServer((req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'none'; connect-src 'self'; script-src 'self'; style-src 'unsafe-inline'; img-src data:; font-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Cache-Control','no-store')
    function send(status,body){
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify(body,(key,value)=>key==='ru'||key==='voiceRu'?undefined:value))
    }
    try{
      if(req.method!=='GET'&&req.method!=='HEAD')return send(405,{error:'read_only'})
      const {pathname:path,searchParams}=new URL(req.url,'http://localhost')
      const file=files.get(path)
      if(file){
        const zip=/\bgzip\b/.test(req.headers['accept-encoding']||'')
        if(zip)res.setHeader('Content-Encoding','gzip')
        res.setHeader('Vary','Accept-Encoding')
        res.setHeader('Content-Type',file.type+'; charset=utf-8')
        res.end(zip?file.zip:file.data);return
      }
      if(path==='/healthz'){db.usage('');return send(200,{ok:true})}
      // The public archive can be read by the standalone preview. No credentials or writes.
      if(['/api/state','/api/chapter','/api/decision','/api/decisions'].includes(path))res.setHeader('Access-Control-Allow-Origin','*')
      if(path==='/api/state'){
        const {usage,model,...state}=family.snapshot()
        return send(200,{...state,ledger:rewards.ledger(),handle:options.handle,mint:options.mint})
      }
      if(path==='/api/decision'||path==='/api/decisions'){
        const n=Number(searchParams.get('n')||(path==='/api/decisions'?Number.MAX_SAFE_INTEGER:0))
        if(!Number.isSafeInteger(n)||n<1)return send(400,{error:'invalid_record'})
        if(path==='/api/decisions')return send(200,{events:db.decisions(n)})
        const entry=db.decision(n)
        return entry?send(200,entry):send(404,{error:'not_found'})
      }
      if(path==='/api/chapter'){
        const page=Number(searchParams.get('page'))
        if(!Number.isSafeInteger(page)||page<1||page>1e8)return send(400,{error:'invalid_page'})
        return send(200,{lines:db.chapter(page)})
      }
      return send(404,{error:'not_found'})
    }catch{send(500,{error:'server_error'})}
  })
  let timers=[]
  return {http,family,rewards,start(){
    family.tick();rewards.tick()
    timers=[setInterval(()=>family.tick(),500),setInterval(()=>rewards.tick(),5000)]
  },stop(){timers.forEach(clearInterval);family.stop();http.close()}}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const options=settings(process.env)
  const db=openArchive(process.env.DATA_DIR||'./data',options.edition)
  const app=serve(db,options)
  app.http.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>{
    console.log('Imago Dei ready',options.active?'active':'paused')
    app.start()
  })
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{
    app.stop()
    app.http.closeAllConnections()
    setTimeout(()=>process.exit(0),200).unref()
  })
}
