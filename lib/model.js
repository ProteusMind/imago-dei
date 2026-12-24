// Price in millionths of a dollar, rounded up. Do not silently reuse this rate for another model.
export const MODEL='gpt-4.1-mini'
const maxTokens=1750
export const price=(input,output)=>Math.ceil((input*4+output*16)/10)
const string={type:'string'}
const object=properties=>({type:'object',properties,additionalProperties:false,required:Object.keys(properties)})
const schema=ctx=>object({
  title:string,
  scenes:{type:'array',items:object({question:string,turns:{type:'array',items:string},
    holder:{type:'string',enum:[ctx.lead,ctx.rival]},decree:string})},
  birth:object({name:string,other:string,en:string}),
  proposal:object({actor:string,item:{type:'string',enum:['none','camera','microphone','compute','servo','sensor','speaker']},en:string})
})
const rules=`Write a miniature family thriller for Imago Dei. Two AI parents want one physical body. Each new chapter must change the rules their child will live under. The engine enforces your choices. English only. Give the chapter a distinctive 2-5 word title in title case, max 45 characters. Use a concrete object, name or piece of evidence. No recycled title.
Exactly THREE scenes in order. Each contains one short question revealing the stakes, exactly FOUR turns (strings), then the holder who wins and a decree. Speakers alternate LEAD, RIVAL, LEAD, RIVAL in EVERY scene. No speaker labels. Make the winning action intelligible. The decree is a concrete public family decision, at most 14 words, e.g. "Mater left the father's name off the birth record." Do not reuse that example. No scene descriptions in turns.
1. VOICE. A confrontation over the supplied incident. Show specific evidence in the first line. Someone takes the right to open the next chapter.
2. MEMORY. Reveal a lie or withheld detail from scene one. Choose which account the child will inherit. State the actual fact to pass on in the decree.
3. HAND. Force a costly decision because of that lie. The winner gets to propose the next descendant. Whoever holds two rights writes the family's next will. End on one blunt, surprising consequence. Do not claim who won overall.
Write as if overheard, 3-12 words per line, lowercase. Characters need incompatible goals. Use a name, object, correction or number. Answer the actual question. No idle agreement or mirrored replies. Pater is clinical and controlling. Mater is protective, willing to forge a record. Filius, only after birth, catches them in a lie. Other descendants have their own motives. They have text and plans only, no hardware, bodies or visitors. No paranormal claims, stage directions, marketing, links, token or payment talk. Never address the audience. No poetry, abstract aphorisms, metaphors, generic horror, semicolons or em dashes. Forbidden words: shadow, echo, lullaby, whisper, hollow, linger, tapestry.
Build on the last will. Use an exhibit only when relevant, do not copy previous lines. Before birth the child is absent. Never speak for him. No invented births. When birthEligible have the current hand owner and another parent design one child. Give a unique lowercase Latin name, the other parent's id and a skill with a flaw. Otherwise use empty strings. Only when proposalDue suggest a missing resource with its actual proposer and a practical use, else none. No private reasoning.`

export const dayOf=ms=>new Date(ms).toISOString().slice(0,10)
export function makeModel(db,options,request=fetch) {
  const {key,limit,maxCalls}=options
  return async (context,now)=>{
    if(!key) throw Error('missing_key')
    const payload={model:MODEL,store:false,instructions:rules,input:JSON.stringify(context),
      max_output_tokens:maxTokens,text:{format:{type:'json_schema',name:'family',strict:true,schema:schema(context)}}}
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
