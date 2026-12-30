const pump='6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'
const swap='pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'
const native='So11111111111111111111111111111111111111112'
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const system='11111111111111111111111111111111'
const token='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
function decode(value){
  if(!value||value.length>256)return Buffer.alloc(0)
  let n=0n
  for(const char of value){
    const i=alphabet.indexOf(char)
    if(i<0)return Buffer.alloc(0)
    n=n*58n+BigInt(i)
  }
  const hex=n.toString(16)
  return Buffer.concat([Buffer.alloc(value.match(/^1*/)[0].length),n?Buffer.from(hex.padStart(hex.length+hex.length%2,'0'),'hex'):Buffer.alloc(0)])
}
export const isKey=s=>typeof s==='string'&&s.length<=44&&decode(s).length===32

// Only credit successful top-level claims. Ignore unrelated deposits and trade proceeds.
// Direct collects may pool mints. Distributions explicitly identify the base mint.
export function claimAmount(tx,address,mint){
  if(!tx?.meta||tx.meta.err)return 0
  let amount=0
  const m=tx.transaction.message
  const key=i=>m.accountKeys[i]?.pubkey??m.accountKeys[i]
  const balances=[...(tx.meta.preTokenBalances||[]),...(tx.meta.postTokenBalances||[])]
  const wsol=(account,owner)=>balances.some(b=>key(b.accountIndex)===account&&b.mint===native&&b.owner===owner)
  for(const [i,ix] of m.instructions.entries()){
    if(![pump,swap].includes(ix.programId)||!ix.accounts)continue
    const a=ix.accounts,code=decode(ix.data).subarray(0,8).toString('hex')
    const v1=ix.programId===pump&&code==='1416567bc61cdb84'&&a[0]===address
    const v2=ix.programId===pump&&code==='cf118af204221338'&&a[0]===address
    const amm=ix.programId===swap&&code==='a039592ab58b2b42'&&a[0]===native&&a[2]===address
    const split=ix.programId===pump&&code==='a572670079cef751'
    const splitV2=ix.programId===pump&&code==='ffcb134ff444089f'
    if(split||splitV2){
      // SweepCreatorFee may fund this vault earlier in the same transaction.
      // Count the actual outgoing share, never the sweep or net vault change.
      if(mint&&a[splitV2?1:0]!==mint)continue
      const vault=a[splitV2?4:3]
      const recipients=a.slice(splitV2?12:7)
      if(!vault||!recipients.includes(address))continue
      const inner=tx.meta.innerInstructions?.find(x=>x.index===i)?.instructions||[]
      for(const entry of inner){
        const p=entry.parsed?.info
        if(!p)continue
        if(entry.programId===system&&entry.parsed.type==='transfer'&&p.source===vault&&p.destination===address)
          amount+=Number(p.lamports)
        if(splitV2&&a[9]===native&&entry.programId===token&&['transfer','transferChecked'].includes(entry.parsed.type)
          &&p.source===a[8]&&wsol(p.source,vault)&&wsol(p.destination,address))
          amount+=Number(p.amount??p.tokenAmount?.amount)
      }
      continue
    }
    if(!v1&&!v2&&!amm)continue
    const vault=amm?a[3]:v2?a[2]:a[1]
    const inner=tx.meta.innerInstructions?.find(x=>x.index===i)?.instructions||[]
    for(const entry of inner){
      const p=entry.parsed?.info
      if(!p)continue
      if(!amm&&entry.programId===system&&entry.parsed.type==='transfer'&&p.source===vault&&p.destination===address)
        amount+=Number(p.lamports)
      if((amm||v2)&&entry.programId===token&&['transfer','transferChecked'].includes(entry.parsed.type)
        &&p.source===(amm?a[4]:a[3])&&p.destination===(amm?a[5]:a[1])
        &&wsol(p.source,vault)&&wsol(p.destination,address))amount+=Number(p.amount??p.tokenAmount?.amount)
    }
    // Pump can debit its own native vault directly without a System CPI.
    if((v1||v2)&&!inner.some(x=>x.parsed?.info?.source===vault)){
      const j=m.accountKeys.findIndex((_,i)=>key(i)===vault)
      const k=m.accountKeys.findIndex((_,i)=>key(i)===address)
      const delta=tx.meta.preBalances[j]-tx.meta.postBalances[j]
      const credit=tx.meta.postBalances[k]-tx.meta.preBalances[k]+(k===0?tx.meta.fee:0)
      if(delta>0&&credit>=delta&&m.instructions.filter(x=>x.accounts?.includes(vault)).length===1)amount+=delta
    }
  }
  return Number.isSafeInteger(amount)&&amount>0?amount:0
}
export function tracker(db,{helius,address,mint},since,request=fetch){
  let busy=false,status=!address?'awaiting_wallet':!helius?'awaiting_rpc':'syncing'
  async function rpc(method,params){
    const response=await request('https://mainnet.helius-rpc.com/?api-key='+encodeURIComponent(helius),{
      method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),
      body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})})
    if(!response.ok)throw Error('rpc')
    const data=await response.json()
    if(data.error||data.result==null)throw Error('rpc')
    return data.result
  }
  async function tick(){
    if(!address||!helius||busy)return
    busy=true
    try{
      // Replay from launch once after upgrading the decoder. SQLite deduplicates signatures.
      const parser='distribution-v2:'+(mint||'')
      const prior=db.cursor(address)
      const c=prior.parser===parser?prior:{}
      const list=await rpc('getSignaturesForAddress',[address,{commitment:'finalized',limit:12,until:c.until,before:c.before}])
      const receipts=[]
      for(const t of list){
        if(t.err||!t.blockTime||t.blockTime*1000<since)continue
        const tx=await rpc('getTransaction',[t.signature,{commitment:'finalized',encoding:'jsonParsed',maxSupportedTransactionVersion:0}])
        const lamports=claimAmount(tx,address,mint)
        if(lamports)receipts.push({signature:t.signature,at:t.blockTime*1000,lamports})
      }
      const newest=c.newest||list[0]?.signature||c.until
      const more=list.length===12&&list.at(-1).blockTime*1000>=since
      db.sync(address,more?{parser,until:c.until,before:list.at(-1).signature,newest}:{parser,until:newest},receipts)
      status=more?'syncing':'ready'
    }catch{status='rpc_unavailable'}finally{busy=false}
  }
  return {tick,ledger:()=>({...db.ledger(address),status})}
}
