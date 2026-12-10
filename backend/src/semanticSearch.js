export function createSemanticSearch({env={},fetcher=globalThis.fetch,now=Date.now,timeoutSignal=()=>AbortSignal.timeout(15000)}={}){
  const approved=new Set(String(env.STUDYFLOW_EMBEDDING_COURSES||'').split(',').map(x=>x.trim()).filter(Boolean));
  const enabled=courseId=>env.STUDYFLOW_EMBEDDING_ENABLED==='true'&&Boolean(env.OPENAI_API_KEY)&&approved.has(courseId);
  let start=0,used=0,inFlight=0;
  async function embed(texts){
    const time=now();
    if(time-start>=3600000||time<start){start=time;used=0}
    if(used>=40||inFlight>=2)throw Error('embedding limit');
    used++;inFlight++;
    try{
      const response=await fetcher('https://api.openai.com/v1/embeddings',{
        method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+env.OPENAI_API_KEY},
        signal:timeoutSignal(),body:JSON.stringify({model:'text-embedding-3-small',dimensions:1536,input:texts})
      });
      if(!response.ok)throw Error('embedding unavailable');
      const payload=await response.json();
      if(!Array.isArray(payload.data)||payload.data.length!==texts.length)throw Error('invalid embeddings');
      const result=new Array(texts.length);
      for(const row of payload.data){
        if(!Number.isInteger(row.index)||row.index<0||row.index>=texts.length||result[row.index]||
          !Array.isArray(row.embedding)||row.embedding.length!==1536||
          !row.embedding.every(x=>typeof x==='number'&&Number.isFinite(x))||
          !row.embedding.some(x=>x!==0))throw Error('invalid vector');
        result[row.index]=JSON.stringify(row.embedding);
      }
      return result;
    }finally{inFlight--}
  }
  async function index(db,courseId){
    if(!enabled(courseId))return {status:'disabled',indexed:0};
    const pending=await db.rpc('studyflow_embedding_pending',{p_course_id:courseId});
    if(pending.error||!Array.isArray(pending.data)||pending.data.length>8)throw Error('index read failed');
    const batch=pending.data;
    if(!batch.length)return {status:'complete',indexed:0};
    if(batch.some(r=>typeof r.content!=='string'||!r.content.trim()||r.content.length>2400||typeof r.transcript_id!=='string'||typeof r.source_hash!=='string'))throw Error('invalid batch');
    const vectors=await embed(batch.map(r=>r.content));
    let indexed=0;
    for(let i=0;i<batch.length;i++){
      const row=batch[i];
      const result=await db.rpc('studyflow_embedding_store',{p_course_id:courseId,p_transcript_id:row.transcript_id,p_source_hash:row.source_hash,p_embedding:vectors[i]});
      if(result.error)throw Error('index write failed');
      if(result.data===true)indexed++;
    }
    return {status:'batch',indexed,attempted:batch.length};
  }
  async function search(db,courseId,question,fallback){
    if(!enabled(courseId)||!question.trim())return fallback;
    // Preserve chronological extractive summaries rather than replacing them with ranked matches.
    if(/^(?:(?:請|幫我|請幫我)?整理)?(?:這堂課|這門課|本課程)?的?(?:核心觀念|重點|摘要|概念|內容)(?:是什麼|有哪些|整理)?$/.test(question.replace(/[^\p{L}\p{N}]/gu,'')))return fallback;
    try{
      const [vector]=await embed([question.slice(0,1600)]);
      const match=await db.rpc('studyflow_embedding_match',{p_course_id:courseId,p_embedding:vector});
      if(match.error||!Array.isArray(match.data))throw Error('match failed');
      const candidates=match.data.filter(r=>r.segment_id&&r.video_id&&typeof r.content==='string'&&r.content.trim()&&Number.isFinite(r.start_seconds)&&r.start_seconds>=0&&Number.isFinite(r.similarity)&&r.similarity>=0.55)
        .map(r=>({segmentId:r.segment_id,videoId:r.video_id,title:r.title||'課程片段',startSec:r.start_seconds,text:r.content.slice(0,1200)}));
      if(!candidates.length)return fallback;
      const seen=new Set(),citations=[...candidates,...(fallback.citations||[])].filter(c=>{if(seen.has(c.segmentId))return false;seen.add(c.segmentId);return true}).slice(0,4);
      const time=sec=>Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
      return {...fallback,status:'answered',mode:'retrieval',retrieval:'hybrid',citations,answer:'依照課程逐字稿：\n'+citations.map(c=>'【'+time(c.startSec)+' '+c.title+'】'+c.text).join('\n')};
    }catch{return {...fallback,semanticUnavailable:true}}
  }
  return {enabled,index,search};
}
