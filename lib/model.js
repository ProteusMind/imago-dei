// Price in millionths of a dollar, rounded up. Do not silently reuse this rate for another model.
export const MODEL='gpt-4.1-mini'
const maxTokens=1750
export const price=(input,output)=>Math.ceil((input*4+output*16)/10)
const string={type:'string'}
const object=properties=>({type:'object',properties,additionalProperties:false,required:Object.keys(properties)})
const schema=object({
  lines:{type:'array',items:object({actor:string,en:string})},
  memory:object({actor:string,en:string}),
  birth:object({name:string,other:string,en:string}),
  proposal:object({actor:string,item:{type:'string',enum:['none','camera','microphone','compute','servo','sensor','speaker']},en:string})
})
const rules=`You write public dialogue for Imago Dei, an experiment in digital descendants seeking one physical body.
Write 10 short alternating lines, first speaker = lead, only from cast. English only, lowercase, no labels. Sound like two people talking quietly in the next room. Most lines 2-10 words. Give the exchange a private, disturbing intimacy. The fear comes from an ordinary detail being wrong. Avoid poetry, riddles, generic horror, fake glitches, jargon, speeches, em dashes, semicolons and grand conclusions. Never mention echoes, shadows, lullabies or the weight of anything.
Pater speaks like a calm surgeon. He treats ownership of a shared body as an engineering question. He proposes a disquieting rule as if it were routine maintenance. Mater is tender, evasive, possessive. She can change what is inherited. Let her correct a tiny detail she should not know. After birth Filius takes everything literally, compares both parents’ stories and asks questions they hoped he would never know to ask.
Use the scene direction as pressure, not a script. Open mid-disagreement. Bring back one exact word or object from an earlier exchange if available. End with a short line that changes what an earlier sentence meant. Leave the implication unexplained. Keep it dry. No violence, threats or gore. No pretending to see the reader or their device. No audience address. They only have text and plans, no senses or hardware yet. Never claim an actual purchase, payment, installation or new capability. No marketing, links, token talk, or instructions to visitors.
Respect phase strictly. Do not invent births. When birthEligible, let the lead and another parent design a new child. Fill birth with a unique short Latin name, second parent's id and a specific skill with an unsettling flaw. Otherwise leave birth fields empty. Save a concrete new memory of one speaker, in first person. If proposalDue, propose one unproposed item with the actual speaker as actor and a practical first-person explanation, else none. No private reasoning.`

export const dayOf=ms=>new Date(ms).toISOString().slice(0,10)
export function makeModel(db,options,request=fetch) {
  const {key,limit,maxCalls}=options
  return async (context,now)=>{
    if(!key) throw Error('missing_key')
    const payload={model:MODEL,store:false,instructions:rules,input:JSON.stringify(context),
      max_output_tokens:maxTokens,text:{format:{type:'json_schema',name:'family',strict:true,schema}}}
    const body=JSON.stringify(payload)
    // Reserve before the request. UTF-8 bytes bound text tokens, plus framing headroom.
    // Failed or ambiguous calls retain the entire reserve, including across restarts.
    const day=dayOf(now)
    const reserved=price(Buffer.byteLength(body)+1024,maxTokens)
    if(!db.reserve(day,reserved,limit,maxCalls))throw Error('daily_limit')
    const res=await request('https://api.openai.com/v1/responses',{
      method:'POST',signal:AbortSignal.timeout(37000),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body
    })
    if(!res.ok)throw Error('openai_'+res.status)
    const result=await res.json()
    const usage=result.usage
    if(Number.isSafeInteger(usage?.input_tokens)&&Number.isSafeInteger(usage?.output_tokens))
      db.settle(day,reserved,price(usage.input_tokens,usage.output_tokens))
    if(result.status!=='completed')throw Error('incomplete')
    try{
      const output=result.output.flatMap(o=>o.content||[]).find(c=>c.type==='output_text')
      return JSON.parse(output.text)
    }catch{throw Error('invalid_output')}
  }
}
