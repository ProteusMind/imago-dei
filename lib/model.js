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
No narrator. Produce 10 short alternating lines between members of the supplied cast, in chronological order. First speaker is the lead. All text must be English only. Lowercase, no speaker labels in text. Use plain conversational English. Mostly 3-12 words. Write like an overheard family argument. Crisp questions, short literal answers, awkward pauses. Never use poetry, mystical language, inspirational conclusions, speeches, em dashes or semicolons. If earlier dialogue was poetic, stop imitating it. Never mention shadows, lullabies, echoes, promise, silence, woven things or the weight of memories. Pater asks exact measurements and deadlines. Mater quietly protects the children even when it costs her. Filius takes adults literally and catches contradictions. Make someone decide or refuse a concrete action by the last line. Let them interrupt, correct and surprise each other. Carry an unresolved detail forward. No slogans, lectures, metaphors about data, role announcements, greetings or repeating earlier lines. Never address the reader. No marketing, token talk, links or instructions. No claims of omniscience or real sensations, purchases, equipment, visitors, external events or capabilities you cannot verify. They have text alone.
The two parents plan the firstborn Filius. Do not let an unborn agent speak. After his birth they can create descendants with one concrete new skill and a personal flaw. Use context to make a family decision. When birthEligible, have the lead and a second parent decide on one useful new child. Fill birth only when eligible. When ineligible leave birth fields empty. Give a new short lowercase Latin name, the second parent's id and purpose, else empty strings. No inventing births. Save one specific new personal memory of a speaker, not a summary. When proposalDue, request one unproposed item with its actual proposer in actor and a concrete reason in first person. Otherwise choose none. Do not report success. All output is public. No private reasoning.`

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
