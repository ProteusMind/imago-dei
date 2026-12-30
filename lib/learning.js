// A separate, incrementally trained word predictor for each member of the family.
// Only archived dialogue is used. Neither examples nor scores come from the planner.
const tokens=s=>(s.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g)||[])
const random=n=>Math.imul(n,2654435761)>>>0
export function exercise(line,offset=0){
  const words=tokens(line.en)
  if(words.length<3)return
  const i=1+(random(line.n)+offset)%(words.length-2)
  const question=words.slice()
  question[i]='____'
  return {n:line.n,question:question.join(' '),left:words[i-1],right:words[i+1],answer:words[i]}
}

// Small postfix language for ranking candidates. No general-purpose runtime,
// imports, loops, I/O, addresses or user-defined operators.
export const baseline='pair 8 * left right + +'
export function compile(source){
  if(typeof source!=='string'||source.length>100)throw Error('bad_program')
  const ops=source.trim().split(/\s+/)
  if(ops.length>24)throw Error('bad_program')
  let depth=0
  for(const op of ops){
    if(/^(?:pair|left|right|freq|[0-9])$/.test(op))depth++
    else if(!['+','-','*','/','max','min'].includes(op)||--depth<1)throw Error('bad_program')
  }
  if(depth!==1)throw Error('bad_program')
  return vars=>{
    const stack=[]
    for(const op of ops){
      if(op.length>1&&op!=='max'&&op!=='min')stack.push(vars[op])
      else if(/[0-9]/.test(op))stack.push(Number(op))
      else{
        const b=stack.pop(),a=stack.pop()
        const v=op==='+'?a+b:op==='-'?a-b:op==='*'?a*b:op==='/'?a/(b||1):op==='min'?Math.min(a,b):Math.max(a,b)
        stack.push(Math.max(-1e8,Math.min(1e8,v)))
      }
    }
    return stack[0]
  }
}

export function school(lines){
  const data=new Map(lines.map(l=>[l.n,l]))
  const valid=lines.filter(l=>exercise(l))
  const exam=valid.filter(l=>l.n%7===0).sort((a,b)=>random(a.n)-random(b.n)).slice(0,100).map(l=>exercise(l))
  const excluded=new Set(exam.map(x=>x.n))
  const train=valid.filter(l=>!excluded.has(l.n))
  function fit(ids){
    const table=new Map()
    function count(key,w){
      if(!table.has(key))table.set(key,new Map())
      const row=table.get(key)
      row.set(w,(row.get(w)||0)+1)
    }
    for(const n of ids){
      if(excluded.has(n)||!data.has(n))continue
      const ws=tokens(data.get(n).en)
      for(let i=1;i+1<ws.length;i++){
        const w=ws[i]
        count('l'+ws[i-1],w)
        count('r'+ws[i+1],w)
        count(ws[i-1]+' '+ws[i+1],w)
        count('*',w)
      }
    }
    function predict(x,rank){
      const l=table.get('l'+x.left),r=table.get('r'+x.right),p=table.get(x.left+' '+x.right)
      let best=null,score=-Infinity
      for(const word of new Set([...(l?.keys()||[]),...(r?.keys()||[])])){
        const value=rank({left:l?.get(word)||0,right:r?.get(word)||0,pair:p?.get(word)||0,freq:table.get('*').get(word)})
        if(value>score||value===score&&word<best){best=word;score=value}
      }
      return best
    }
    function test(program=baseline){
      const rank=compile(program)
      const hits=exam.filter(x=>predict(x,rank)===x.answer).length
      return {hits,total:exam.length}
    }
    return {test,predict:(x,program=baseline)=>predict(x,compile(program))}
  }
  // Reserve every seventh eligible entry up to entry 700 for evaluation only.
  function addRemark(l){
    if(!l.en||l.n>5000||data.has(-l.n)||!exercise(l))return
    const item={...l,n:-l.n}
    data.set(item.n,item)
    if(l.n<=700&&l.n%7===0){
      excluded.add(item.n)
      exam.push(exercise(item))
    }else train.push(item)
  }
  return {data,train,fit,excluded,addRemark}
}
