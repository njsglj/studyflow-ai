import React,{useEffect,useRef,useState} from 'react';
import {supabase} from './supabase';
import {getCourse,getPlayback} from './api';
import {youtubeId} from './youtube.js';
import {clipFields,draftClipScript,clipRpc} from './shortClips.js';

const rpc=(name,params)=>clipRpc(supabase,name,params);
const empty={id:null,courseId:'',videoId:'',title:'',category:'',description:'',script:'',start:'0',end:'60'};
const labels={draft:'草稿',pending:'待審核',approved:'已通過',rejected:'已退回'};

function ClipPlayer({clip}){
  const [url,setUrl]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const video=useRef(null);
  const seq=useRef(0);
  useEffect(()=>()=>{seq.current++},[]);
  async function load(){
    const version=++seq.current;setBusy(true);setError('');setUrl('');
    try{
      const result=await getPlayback(clip.course_id,clip.video_id);
      if(version!==seq.current)return;
      const parsed=new URL(result.url);
      if(parsed.protocol!=='https:'||parsed.username||parsed.password||youtubeId(result.url))throw Error('此短影片需要私密 MP4 來源。');
      // Let the media engine enforce the playback window between timeupdate events.
      parsed.hash=`t=${clip.start_seconds},${clip.end_seconds}`;
      setUrl(parsed.href);
    }catch(err){if(version===seq.current)setError(err.message||'無法載入影片。')}
    finally{if(version===seq.current)setBusy(false)}
  }
  function ready(e){
    const el=e.currentTarget;
    if(Number.isFinite(el.duration)&&el.duration<clip.end_seconds){el.pause();setError('影片長度不足，請教師重新確認剪輯區間。');setUrl('');return}
    el.currentTime=clip.start_seconds;
  }
  function limit(e){
    const el=e.currentTarget;
    if(el.currentTime>=clip.end_seconds){
      el.pause();
      if(el.currentTime>clip.end_seconds)el.currentTime=clip.end_seconds;
    }
    else if(el.currentTime<clip.start_seconds)el.currentTime=clip.start_seconds;
  }
  return <div className="clip-player">
    {url?<video ref={video} src={url} controls playsInline preload="metadata" onLoadedMetadata={ready} onTimeUpdate={limit} onSeeking={limit}
      onError={()=>setError('影片播放失敗，請重新載入。')}/>:<button type="button" disabled={busy} onClick={load}>{busy?'載入中…':'載入短影片'}</button>}
    {url&&<button type="button" onClick={()=>{const el=video.current;if(el){el.currentTime=clip.start_seconds;el.play().catch(()=>{})}}}>重播片段</button>}
    {error&&<p role="alert">{error} <button type="button" onClick={load}>重新載入</button></p>}
  </div>
}

function DraftEditor({courses,userId,onSaved,editing,onCancel}){
  const [draft,setDraft]=useState(empty);
  const [course,setCourse]=useState(null);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const pending=useRef(false);
  const owned=courses.filter(c=>c.teacherId===userId);
  useEffect(()=>{
    setDraft(editing?{id:editing.id,courseId:editing.course_id,videoId:editing.video_id,title:editing.title,category:editing.category,description:editing.description,script:editing.script,start:String(editing.start_seconds),end:String(editing.end_seconds)}:empty);
    setMessage('');setError('');
  },[editing]);
  useEffect(()=>{
    let active=true;setCourse(null);
    if(draft.courseId)getCourse(draft.courseId).then(c=>{if(active)setCourse(c)}).catch(()=>{if(active)setError('無法載入來源課程。')});
    return()=>{active=false};
  },[draft.courseId]);
  function field(name,value){setDraft(d=>({...d,[name]:value,...(name==='courseId'?{videoId:''}:{})}))}
  function script(){
    setError('');setMessage('');
    try{
      const fields=clipFields(draft);
      const value=draftClipScript(course?.transcripts,draft.videoId,fields.p_start,fields.p_end);
      if(!value)throw Error('指定區間尚無教材，請先建立逐字稿或手動撰寫。');
      field('script',value);setMessage('已擷取教材腳本，請核對時間與文字。');
    }catch(err){setError(err.message)}
  }
  async function save(e){
    e.preventDefault();if(pending.current)return;
    pending.current=true;setBusy(true);setError('');setMessage('');
    try{
      const fields=clipFields(draft);
      if(course?.id!==draft.courseId||!course.videos?.some(v=>v.id===draft.videoId))throw Error('請選擇有效來源影片。');
      const id=await rpc('studyflow_short_clip_save',fields);
      if(typeof id!=='string')throw Error('儲存結果未確認，請重新整理。');
      setDraft(empty);onCancel();onSaved();setMessage('已儲存草稿，可從下方提交審核。');
    }catch(err){setError(err.message)}finally{pending.current=false;setBusy(false)}
  }
  return <form className="panel manage-course-form" onSubmit={save}>
    <h3>{editing?'修改短影片草稿':'新增教學短影片'}</h3>
    <p className="muted">請先在課程管理上傳私密 MP4。此處引用原影片的 1–60 秒片段，不另行轉檔。</p>
    <fieldset disabled={busy}>
      <label>來源課程<select value={draft.courseId} disabled={Boolean(editing)} onChange={e=>field('courseId',e.target.value)} required><option value="">選擇課程</option>{owned.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
      <label>來源影片<select value={draft.videoId} onChange={e=>field('videoId',e.target.value)} required><option value="">選擇影片</option>{(course?.videos||[]).map(v=><option key={v.id} value={v.id}>{v.title}</option>)}</select></label>
      <label>短影片標題<input value={draft.title} maxLength={120} required onChange={e=>field('title',e.target.value)}/></label>
      <label>分類<input value={draft.category} maxLength={40} required onChange={e=>field('category',e.target.value)}/></label>
      <label>開始秒數<input type="number" min={0} step={1} required value={draft.start} onChange={e=>field('start',e.target.value)}/></label>
      <label>結束秒數<input type="number" min={1} step={1} required value={draft.end} onChange={e=>field('end',e.target.value)}/></label>
      <label>簡介<textarea value={draft.description} maxLength={500} onChange={e=>field('description',e.target.value)}/></label>
      <div className="manage-course-actions"><button type="button" onClick={script}>擷取教材腳本</button></div>
      <label>教學腳本<textarea rows={5} maxLength={2000} value={draft.script} onChange={e=>field('script',e.target.value)}/></label>
      <div className="manage-course-actions"><button type="submit">儲存草稿</button>{editing&&<button type="button" onClick={onCancel}>取消修改</button>}</div>
    </fieldset>
    {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
  </form>
}

export default function ShortClips({role,userId,courses,onOpen}){
  const [rows,setRows]=useState([]);
  const [offset,setOffset]=useState(0);
  const [revision,setRevision]=useState(0);
  const [filter,setFilter]=useState('');
  const [editing,setEditing]=useState(null);
  const [comments,setComments]=useState({});
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const pending=useRef(false);
  const refresh=()=>setRevision(r=>r+1);
  useEffect(()=>{
    let active=true;setLoading(true);setRows([]);setError('');
    rpc('studyflow_short_clip_list',{p_offset:offset}).then(data=>{
      if(!Array.isArray(data))throw Error('名單格式錯誤。');
      if(active)setRows(data);
    }).catch(err=>{if(active)setError(err.message)}).finally(()=>{if(active)setLoading(false)});
    return()=>{active=false};
  },[offset,revision]);
  async function action(name,params){
    if(pending.current)return;pending.current=true;setBusy(true);setError('');setMessage('');
    try{
      if(await rpc(name,params)!==true)throw Error('狀態已變更或權限不足，請重新整理。');
      setMessage('操作完成。');refresh();
    }catch(err){setError(err.message)}finally{pending.current=false;setBusy(false)}
  }
  const categories=[...new Set(rows.map(r=>r.category))];
  return <section className="short-clips">
    <div className="section-head"><div><span className="eyebrow">SHORT LEARNING</span><h3>{role==='teacher'?'短影片投稿管理':role==='admin'?'教學短影片審核':'教學短影片牆'}</h3></div><button type="button" className="text-btn" onClick={refresh} disabled={loading||busy}>重新整理</button></div>
    {role==='teacher'&&<DraftEditor courses={courses} userId={userId} editing={editing} onCancel={()=>setEditing(null)} onSaved={refresh}/>}
    <label>本頁分類<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">全部</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
    {loading&&<p role="status">讀取中…</p>}{error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
    {!loading&&!rows.length&&<p>目前沒有可顯示的短影片。</p>}
    <div className="short-grid">{rows.filter(r=>!filter||r.category===filter).map(clip=><article className="panel short-card" key={clip.id}>
      <span className="tag">{clip.category} · {labels[clip.status]||clip.status}</span><h3>{clip.title}</h3>
      <p className="muted">{clip.course_title} · {clip.end_seconds-clip.start_seconds} 秒</p>
      <ClipPlayer key={clip.id+':'+clip.video_id+':'+clip.start_seconds+':'+clip.end_seconds} clip={clip}/>
      <p>{clip.description}</p>
      {clip.script&&<details><summary>教學腳本</summary><p className="clip-script">{clip.script}</p></details>}
      {clip.review_comment&&<p role="status">審核意見：{clip.review_comment}</p>}
      <div className="manage-course-actions"><button type="button" onClick={()=>onOpen(clip.course_id)}>前往完整課程</button></div>
      {role==='teacher'&&['draft','rejected'].includes(clip.status)&&<div className="manage-course-actions">
        <button type="button" disabled={busy} onClick={()=>setEditing(clip)}>修改草稿</button>
        <button type="button" disabled={busy} onClick={()=>action('studyflow_short_clip_submit',{p_id:clip.id})}>提交審核</button>
      </div>}
      {role==='admin'&&['pending','approved'].includes(clip.status)&&<>
        <label>審核意見<textarea maxLength={500} value={comments[clip.id]||''} onChange={e=>setComments(old=>({...old,[clip.id]:e.target.value}))}/></label>
        <div className="manage-course-actions">
          {clip.status==='pending'&&<button type="button" disabled={busy} onClick={()=>action('studyflow_short_clip_review',{p_id:clip.id,p_decision:'approved',p_comment:comments[clip.id]||''})}>通過</button>}
          <button type="button" disabled={busy||!(comments[clip.id]||'').trim()} onClick={()=>action('studyflow_short_clip_review',{p_id:clip.id,p_decision:'rejected',p_comment:comments[clip.id]||''})}>{clip.status==='approved'?'撤回發布':'退回'}</button>
        </div>
      </>}
    </article>)}</div>
    <div className="manage-course-actions"><button type="button" disabled={!offset||loading||busy} onClick={()=>{setFilter('');setOffset(n=>Math.max(0,n-50))}}>上一頁</button><button type="button" disabled={rows.length<50||loading||busy||offset>=10000} onClick={()=>{setFilter('');setOffset(n=>n+50)}}>下一頁</button></div>
  </section>
}
