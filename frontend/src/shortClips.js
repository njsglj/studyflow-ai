export function clipFields(draft) {
  const title=String(draft.title??'').trim(),category=String(draft.category??'').trim(),description=String(draft.description??''),script=String(draft.script??'');
  const start=Number(draft.start),end=Number(draft.end);
  if(!title||title.length>120||!category||category.length>40||description.length>500||script.length>2000)throw Error('請確認標題、分類及文字長度。');
  if(String(draft.start??'').trim()===''||String(draft.end??'').trim()===''||!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start||end-start>60||end>2147483647)throw Error('請輸入有效的起訖秒數，長度最多 60 秒。');
  if(!draft.courseId||!draft.videoId)throw Error('請選擇課程與來源影片。');
  return {p_id:draft.id||null,p_course_id:draft.courseId,p_video_id:draft.videoId,p_title:title,p_category:category,p_description:description,p_script:script,p_start:start,p_end:end};
}

export function draftClipScript(transcripts,videoId,start,end){
  const rows=(Array.isArray(transcripts)?transcripts:[]).filter(r=>r?.videoId===videoId&&Number.isFinite(r.startSec)&&r.startSec>=start&&r.startSec<end&&typeof r.text==='string'&&r.text.trim()).sort((a,b)=>a.startSec-b.startSec).slice(0,3);
  return rows.length?rows.map(r=>'【'+Math.floor(r.startSec/60)+':'+String(Math.floor(r.startSec%60)).padStart(2,'0')+'】'+r.text.trim()).join('\n').slice(0,2000):'';
}
export async function clipRpc(client,name,params){
  const {data,error}=await client.rpc(name,params);
  if(error?.code==='42501')throw Error('沒有操作此短影片的權限。');
  if(error?.code==='22023')throw Error('短影片資料或來源影片不符合規格。');
  if(error)throw Error('短影片操作失敗，請確認資料庫 Migration 與網路。');
  return data;
}
