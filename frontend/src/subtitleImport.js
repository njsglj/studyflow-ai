export function parseSubtitleFile(source){
  if(typeof source!=='string'||source.length>500000)throw Error('字幕檔內容過大，請分批匯入。');
  const value=source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
  if(!value)throw Error('字幕內容為空。');
  const toMillis=s=>{
    const m=/^(?:(\d{2,}):)?(\d{2}):(\d{2})[.,](\d{3})$/.exec(s);
    if(!m||Number(m[2])>=60||Number(m[3])>=60)return null;
    const ms=((Number(m[1]||0)*60+Number(m[2]))*60+Number(m[3]))*1000+Number(m[4]);
    return Number.isSafeInteger(ms)&&ms<=2147483646000?ms:null;
  };
  const cues=[];
  const blocks=value.split(/\n[ \t]*\n+/);
  const isVtt=/^WEBVTT(?:[ \t]|$)/.test(blocks[0]?.split('\n')[0]||'');
  for(let i=0;i<blocks.length;i++){
    const lines=blocks[i].split('\n').map(l=>l.trim());
    if(isVtt&&i===0){if(lines.some(l=>l.includes('-->')))throw Error('VTT 標頭後須有空白行。');continue}
    if(isVtt&&/^(NOTE(?:\s|$)|STYLE$|REGION$)/.test(lines[0]))continue;
    const index=lines.findIndex(l=>l.includes('-->'));
    if(index<0||index>1)throw Error('字幕格式錯誤，第 '+(i+1)+' 區塊缺少時間碼。');
    const m=/^(\S+)\s+-->\s+(\S+)(?:\s+.*)?$/.exec(lines[index]);
    const start=m?toMillis(m[1]):null,end=m?toMillis(m[2]):null;
    if(start===null||end===null||end<=start)throw Error('字幕時間碼不正確。');
    const text=lines.slice(index+1).join(' ').replace(/<[^>]*>/g,'').replace(/\{\\[^}]*\}/g,'').replace(/&(?:amp|lt|gt|nbsp|quot);/g,x=>({'&amp;':'&','&lt;':'<','&gt;':'>','&nbsp;':' ','&quot;':'"'}[x])).replace(/\s+/g,' ').trim();
    if(!text)continue;
    if(text.length>1200)throw Error('單一字幕超過 1200 字，請先切割字幕。');
    cues.push({start,end,text});
  }
  if(!cues.length)throw Error('找不到有效字幕。');
  cues.sort((a,b)=>a.start-b.start||a.end-b.end);
  const segments=[];
  let current=null;
  function flush(){
    if(!current)return;
    segments.push({title:'字幕片段 '+(segments.length+1),content:current.text,start_seconds:Math.floor(current.start/1000),end_seconds:Math.ceil(current.end/1000),keywords:[]});
    current=null;
    if(segments.length>100)throw Error('單次最多 100 個知識片段，請分割字幕檔後再匯入。');
  }
  for(const cue of cues){
    if(current&&cue.start<=current.end&&cue.text===current.last){current.end=Math.max(current.end,cue.end);continue}
    if(current&&(cue.end-current.start>45000||cue.start-current.end>5000||current.text.length+cue.text.length+1>1200))flush();
    if(!current)current={...cue,last:cue.text};
    else{current.text+=' '+cue.text;current.end=Math.max(current.end,cue.end);current.last=cue.text;}
  }
  flush();
  return segments;
}
