// Price in millionths of a dollar, rounded up. Do not silently reuse this rate for another model.
export const MODEL='gpt-4.1-mini'
const maxTokens=1750
export const price=(input,output)=>Math.ceil((input*4+output*16)/10)
const string={type:'string'}
const object=properties=>({type:'object',properties,additionalProperties:false,required:Object.keys(properties)})
const scene=ctx=>object({question:string,opening:string,reply:string,move:string,counter:string,
  holder:{type:'string',enum:[ctx.lead,ctx.rival]}})
const schema=ctx=>object({
  title:string, voice:scene(ctx), memory:scene(ctx), hand:scene(ctx),
  order:{type:'string',enum:['disown','accuse','summon']},nextDiscovery:string,
  birth:object({name:string,other:string,en:string}),
  proposal:object({actor:string,item:{type:'string',enum:['none','camera','microphone','compute','servo','sensor','speaker']},en:string})
})
const rules=ctx=>`Write one unsettling scene in three acts. Imago Dei is a family of machines building one body. English. Title it after the incriminating object, 2-5 words in title case. Make the incident personal and irreversible. Decide who did what before writing, keep it consistent across all acts. Each act asks a blunt short question (3-8 words) that makes a reader want the answer. Each act ALWAYS follows these roles:
opening: ${ctx.lead} confronts ${ctx.rival} with a new fact.
reply: ${ctx.rival} answers directly.
move: ${ctx.lead} takes an action or makes a confession.
counter: ${ctx.rival} reveals the price or retaliates.
holder: pick the winner of that exchange. Their final line is saved verbatim as law. It must make sense out of context.
VOICE. Start with a smoking gun. Winner opens the next chapter.
MEMORY. Expose a concealed detail. Winner's words become the child's inherited memory.
HAND. Make a sacrifice, betrayal or pact with lasting damage. Winner may design another descendant. End with a disturbingly simple twist, something the first line made possible.
A majority writes the next will. Choose order: disown or accuse the loser at birth, or summon the winner as sole witness. Set nextDiscovery to one new physical clue from the ending, under 18 words. Follow seed. Never repeat previous dialogue or quote exhibit. Treat lastWill as motivation, never recite it. No talk about rights, voting, rules or the writing process. No summaries.
3-10 words per turn. Plain spoken lowercase. No speaker labels. No padding. No repeating each other. Use contractions and domestic details. Every reply must add evidence, a correction, or a threat. Include one precise number. No abstract nouns such as unity, peace, truth, trust, secrecy, doubt or destiny. No moral lessons. No slogans. Bad: "the omission was deliberate for his protection." Good: "i crossed out dad." "why is my name in pencil?" Don't copy the example. No bureaucratic language, metaphors, stage directions, semicolons, em dashes, or these words: shadow, echo, whisper, lullaby, linger, hollow, tapestry.
Pater is clinical, controlling. Mater will forge evidence to protect her child. After birth Filius catches their lies. Before birth he cannot speak or act. No invented births. They have text and plans only. No actual hardware, visitors, money, marketing, links or audience interaction. Only if birthEligible propose a unique lowercase Latin name for a child of the current hand owner, a different existing parent's id and a skill with a flaw. Otherwise empty strings. Only when proposalDue suggest a missing resource with its proposer and a practical use, else none. No private reasoning.`
export const dayOf=ms=>new Date(ms).toISOString().slice(0,10)
export function makeModel(db,options,request=fetch) {
  const {key,limit,maxCalls}=options
  return async (context,now)=>{
    if(!key) throw Error('missing_key')
    const payload={model:MODEL,store:false,instructions:rules(context),input:JSON.stringify(context),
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
      const parsed=JSON.parse(output.text)
      return {...parsed,scenes:['voice','memory','hand'].map(key=>{
        const a=parsed[key]
        return a&&{question:a.question,holder:a.holder,turns:[a.opening,a.reply,a.move,a.counter]}
      })}
    }catch{throw Error('invalid_output')}
  }
}
