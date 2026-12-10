export function buildStudyMaterials(transcripts, videoId = '', maxQuestions = 5) {
  const clean = value => String(value ?? '').normalize('NFKC').trim();
  const key = value => clean(value).toLowerCase();
  const seen = new Set();
  const segments = (Array.isArray(transcripts) ? transcripts : []).filter(s => s?.id && s.videoId &&
    (!videoId || s.videoId === videoId) && typeof s.text === 'string' && s.text.trim() &&
    Number.isFinite(s.startSec) && s.startSec >= 0)
    .filter(s => {if(seen.has(s.id))return false;seen.add(s.id);return true;})
    .sort((a,b)=>a.startSec-b.startSec||String(a.id).localeCompare(String(b.id)));
  const citation = s => ({ segmentId:s.id, videoId:s.videoId, title:s.title || '課程片段', startSec:Math.floor(s.startSec) });
  const summary = segments.slice(0,8).map(s => ({...citation(s), excerpt:s.text.trim().slice(0,300), truncated:s.text.trim().length>300}));
  const validTerm = t => t.length >= 2 && t.length <= 40 && /^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(t);
  const words = s => [...new Map((Array.isArray(s.keywords)?s.keywords:[]).map(clean).filter(validTerm).map(t=>[key(t),t])).values()];
  const allWords = [...new Map(segments.flatMap(words).map(t=>[key(t),t])).values()];
  const questions = [];
  const used = new Set();
  const limit = Number.isInteger(maxQuestions) ? Math.max(0,Math.min(10,maxQuestions)) : 5;
  for(const s of segments){
    if(questions.length>=limit)break;
    const source=clean(s.text);
    for(const term of words(s).sort((a,b)=>b.length-a.length)){
      if(used.has(key(term)))continue;
      const escaped=term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      const latin=/^[a-z0-9 _-]+$/i.test(term);
      const pattern=latin ? '(?<![a-z0-9])'+escaped+'(?![a-z0-9])' : escaped;
      const regex=new RegExp(pattern,'giu');
      const matches=[...source.matchAll(regex)];
      if(matches.length!==1)continue;
      const index=matches[0].index;
      const start=Math.max(0,index-100), end=Math.min(source.length,index+term.length+100);
      const excerpt=source.slice(start,end);
      const blank=excerpt.replace(regex,'＿＿＿');
      if(blank===excerpt)continue;
      const distractors=allWords.filter(w=>key(w)!==key(term)&&!key(source).includes(key(w))&&
        !key(w).includes(key(term))&&!key(term).includes(key(w))).slice(0,3);
      if(distractors.length!==3)continue;
      const choices=[...distractors];const correctIndex=questions.length%4;
      choices.splice(correctIndex,0,matches[0][0]);
      questions.push({...citation(s),id:s.id+':'+key(term),prompt:(start?'…':'')+blank+(end<source.length?'…':''),
        options:choices,correctIndex,explanation:(start?'…':'')+excerpt+(end<source.length?'…':'')});
      used.add(key(term));break;
    }
  }
  return {summary,questions,totalSegments:segments.length,summaryLimited:segments.length>summary.length};
}
