export function normalizeSpeechSegments(rows) {
  if(!Array.isArray(rows)||!rows.length||rows.length>10000)throw Error('missing speech timestamps');
  const sorted=rows.map(row=>{
    if(typeof row.text!=='string'||!Number.isFinite(row.start)||!Number.isFinite(row.end)||
        row.start<0||row.end<=row.start||row.end>2147483646)throw Error('invalid speech timestamps');
    const text=row.text.trim().replace(/\s+/g,' ');
    if(text.length>1200)throw Error('speech segment too long');
    return {start:row.start,end:row.end,text};
  }).filter(r=>r.text).sort((a,b)=>a.start-b.start||a.end-b.end);
  const output=[];
  let current;
  const flush=()=>{
    if(!current)return;
    output.push({title:'語音轉錄片段 '+(output.length+1),content:current.text,start_seconds:Math.floor(current.start),end_seconds:Math.ceil(current.end),keywords:[]});
    current=null;
    if(output.length>100)throw Error('too many speech segments');
  };
  for(const row of sorted){
    if(current&&(Math.max(current.end,row.end)-current.start>45||row.start-current.end>5||current.text.length+row.text.length+1>1200))flush();
    if(!current)current={...row};
    else{current.end=Math.max(current.end,row.end);current.text+=' '+row.text;}
  }
  flush();
  if(!output.length)throw Error('no speech');
  return output;
}

export function createSpeechTranscriber({env={},fetcher=globalThis.fetch,now=Date.now,timeoutSignal=()=>AbortSignal.timeout(60000),makeForm=()=>new FormData()}={}){
  const allowed=new Set(String(env.STUDYFLOW_STT_COURSES||'').split(',').map(x=>x.trim()).filter(Boolean));
  let running=false,lastRequest=null;
  return async function transcribe(db,course,video,confirmed){
    if(env.STUDYFLOW_STT_ENABLED!=='true'||!env.OPENAI_API_KEY||!allowed.has(course.id))return {status:'disabled'};
    if(confirmed!==true)return {status:'consent_required'};
    const parts=typeof video?.storage_path==='string'?video.storage_path.split('/'):[];
    if(video.course_id!==course.id||parts.length!==3||parts[0]!==course.teacher_id||parts[1]!==course.id||
      !/^[^/]+\.mp4$/i.test(parts[2]))return {status:'private_mp4_required'};
    if(running||(lastRequest!==null&&now()-lastRequest<3600000))return {status:'rate_limited'};
    running=true;
    try{
      const bucket=db.storage.from('course-videos');
      const {data:file,error}=await bucket.download(video.storage_path);
      if(error||!file||!Number.isFinite(file.size)||file.size<=0)throw Error('download failed');
      if(file.size>20_000_000)return {status:'too_large'};
      const body=makeForm();
      body.append('file',file,'lesson.mp4');
      body.append('model','whisper-1');
      body.append('response_format','verbose_json');
      body.append('timestamp_granularities[]','segment');
      body.append('prompt','以下為課程教學語音。中文內容使用繁體中文，保留原語言與術語。');
      lastRequest=now();
      const response=await fetcher('https://api.openai.com/v1/audio/transcriptions',{
        method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY},body,signal:timeoutSignal()
      });
      if(!response.ok)throw Error('transcription failed');
      const payload=await response.json();
      return {status:'preview',segments:normalizeSpeechSegments(payload.segments)};
    }finally{running=false}
  };
}
