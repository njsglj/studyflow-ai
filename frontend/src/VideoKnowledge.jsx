import React, { useRef, useState } from 'react';
import { supabase } from './supabase';
import { apiRequest } from './api';
import { parseSubtitleFile } from './subtitleImport.js';

export default function VideoKnowledge({ course, onImported }) {
  const [videoId,setVideoId]=useState('');
  const [preview,setPreview]=useState(null);
  const [busy,setBusy]=useState(false);
  const [consent,setConsent]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const pending=useRef(false);
  const time=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
  const staging=import.meta.env.MODE==='staging';

  async function perform(task) {
    if(pending.current)return;
    pending.current=true;setBusy(true);setError('');setMessage('');
    try{await task()}catch(err){setError(err.message||'知識庫操作失敗。')}
    finally{pending.current=false;setBusy(false)}
  }
  function readFile(event){
    const input=event.currentTarget;
    const file=input.files?.[0];
    input.value='';
    setPreview(null);
    if(!file)return;
    perform(async()=>{
      if(!/\.(srt|vtt)$/i.test(file.name)||file.size>500000)throw Error('請選擇 500 KB 以內的 SRT 或 VTT 字幕。');
      const segments=parseSubtitleFile(await file.text());
      setPreview({name:file.name,segments});
      setMessage('已解析字幕，確認後才會寫入知識庫。');
    });
  }
  function save(){
    if(!preview||!videoId||!course.videos.some(v=>v.id===videoId))return;
    perform(async()=>{
      const {data,error:dbError}=await supabase.rpc('studyflow_import_subtitles',{p_course_id:course.id,p_video_id:videoId,p_segments:preview.segments});
      if(dbError||!Array.isArray(data?.inserted)||!Number.isInteger(data.skipped))throw Error('字幕匯入結果未確認，請重新整理課程或確認資料庫 Migration。');
      const imported=data.inserted.map(row=>({id:row.id,videoId:row.video_id,title:row.title,text:row.content,startSec:row.start_seconds,keywords:[]}));
      onImported(imported);
      setPreview(null);
      setMessage('已新增 '+imported.length+' 個片段，略過 '+data.skipped+' 個重複片段。');
    });
  }
  function transcribe(){
    if(!videoId||!consent||!course.videos.some(v=>v.id===videoId))return;
    if(!window.confirm('此操作會將選定的私密 MP4 傳送至外部語音辨識服務，且可能產生費用。確認具有授權並同意傳輸？'))return;
    setPreview(null);
    perform(async()=>{
      const result=await apiRequest('/courses/'+encodeURIComponent(course.id)+'/videos/'+encodeURIComponent(videoId)+'/transcribe',{
        method:'POST',body:JSON.stringify({confirmed:true})
      });
      const messages={disabled:'自動語音轉錄尚未啟用。',private_mp4_required:'只支援本課程私密 Storage 的 MP4 影片。',too_large:'影片超過 20 MB，請先分割影片或手動匯入字幕。',rate_limited:'目前轉錄額度已使用，請稍後再試。',consent_required:'請先確認外部服務傳輸。'};
      if(messages[result?.status]){setMessage(messages[result.status]);return}
      if(result?.status!=='preview'||!Array.isArray(result.segments)||!result.segments.length)throw Error('無法取得有效轉錄結果。');
      setPreview({name:'AI 語音轉錄（待人工核對）',segments:result.segments});
      setMessage('轉錄完成，請核對字幕與時間碼；確認匯入後才會寫入資料庫。');
    });
  }
  function index(){
    perform(async()=>{
      const result=await apiRequest('/courses/'+encodeURIComponent(course.id)+'/knowledge-index',{method:'POST'});
      if(result?.status==='disabled'){setMessage('向量服務尚未啟用，文字搜尋仍可使用。');return}
      if(result?.status==='complete'){setMessage('目前沒有待索引的合格片段。');return}
      if(result?.status==='batch'&&Number.isInteger(result.indexed)&&Number.isInteger(result.attempted)){
        setMessage('本批完成 '+result.indexed+' / '+result.attempted+' 個片段。可再按一次更新剩餘片段。');return
      }
      throw Error('無法確認索引更新結果。');
    });
  }
  return <section className="manage-course-form video-knowledge">
    <h3>影片知識化與向量索引</h3>
    <p className="muted">匯入已取得授權的字幕，依原時間碼與長度切割。也可選用預設關閉的外部語音轉錄服務。</p>
    <fieldset disabled={busy||!course.videos.length}>
      <label>指定影片<select value={videoId} onChange={e=>{setVideoId(e.target.value);setPreview(null);setConsent(false);setMessage('');setError('')}}>
        <option value="">請選擇影片</option>{course.videos.map(v=><option key={v.id} value={v.id}>{v.title}</option>)}
      </select></label>
      <label>匯入字幕檔<input key={videoId} type="file" accept=".srt,.vtt" disabled={!videoId} onChange={readFile}/></label>
      <label><span><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> 我確認有權使用此影片及其聲音，並同意傳送至外部語音辨識服務。</span></label>
      <div className="manage-course-actions"><button type="button" disabled={busy||staging||!videoId||!consent} onClick={transcribe}>AI 自動轉錄私密 MP4（20 MB 以內）</button></div>
      {preview&&<div>
        <p>已解析 {preview.name}：{preview.segments.length} 個片段（可核對全部片段）。</p>
        {preview.segments.map(s=><article key={s.title} className="study-source">
          <b>{time(s.start_seconds)} – {time(s.end_seconds)}</b><p>{s.content}</p>
        </article>)}
        <div className="manage-course-actions"><button type="button" onClick={save}>確認匯入全部片段</button></div>
      </div>}
    </fieldset>
    <p className="muted">每批最多索引 8 個片段。外部向量服務須先經授權及後端白名單設定，可能產生費用。</p>
    <div className="manage-course-actions"><button type="button" disabled={busy||staging} onClick={index}>更新向量索引</button></div>
    {staging&&<p className="muted">純前端 staging 模式不呼叫外部向量 API。</p>}
    {busy&&<p role="status">處理中…</p>}
    {message&&<p role="status">{message}</p>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
