import React,{useEffect,useRef,useState} from 'react';
import {supabase} from './supabase';
import {adminRpc,supportFields,announcementFields,replyFields,roleFields} from './adminSupport.js';
const rpc=(name,params)=>adminRpc(supabase,name,params);
const date=value=>new Date(value).toLocaleString('zh-TW');
const labels={course:'課程',review:'審核',support:'問題回報',announcement:'系統公告',account:'帳號'};
const statusLabels={open:'待處理',processing:'處理中',resolved:'已解決'};
const roleLabels={student:'學生',teacher:'教師',admin:'管理員'};

export function useUnreadNotices(userId){
 const [count,setCount]=useState(null);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  let active=true,seq=0;
  async function load(){
   const n=++seq;
   try{const value=await rpc('studyflow_notice_count');
    if(active&&n===seq)setCount(Number.isSafeInteger(value)&&value>=0?value:null);
   }catch{if(active&&n===seq)setCount(null)}
  }
  setCount(null);
  load();
  const timer=setInterval(load,60000);
  window.addEventListener('focus',load);
  return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',load)};
 },[userId,revision]);
 return {count,refresh:()=>setRevision(n=>n+1)};
}

function usePage(name,filters={}){
 const [rows,setRows]=useState([]),[offset,setOffset]=useState(0),[revision,setRevision]=useState(0);
 const [loading,setLoading]=useState(true),[error,setError]=useState('');
 const signature=JSON.stringify(filters);
 useEffect(()=>{
  let active=true;setLoading(true);setRows([]);setError('');
  rpc(name,{...JSON.parse(signature),p_offset:offset}).then(data=>{
   if(!Array.isArray(data))throw Error('資料格式錯誤。');
   if(active)setRows(data);
  }).catch(err=>{if(active)setError(err.message)}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[name,signature,offset,revision]);
 return {rows,offset,setOffset,loading,error,refresh:()=>setRevision(n=>n+1)};
}
function Pager({page,busy}){
 return <div className="manage-course-actions">
  <button type="button" disabled={!page.offset||page.loading||busy} onClick={()=>page.setOffset(n=>Math.max(0,n-30))}>上一頁</button>
  <span>第 {Math.floor(page.offset/30)+1} 頁</span>
  <button type="button" disabled={page.rows.length<30||page.loading||busy||page.offset+30>10000} onClick={()=>page.setOffset(n=>n+30)}>下一頁</button>
 </div>;
}
function useAction(){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const pending=useRef(false);
 async function run(task){
  if(pending.current)return;
  pending.current=true;setBusy(true);setError('');setMessage('');
  try{setMessage(await task())}catch(err){setError(err.message||'操作失敗。')}
  finally{pending.current=false;setBusy(false)}
 }
 return {busy,message,error,run};
}
function Feedback({page,action}){
 return <>{page?.loading&&<p role="status">讀取中…</p>}
 {(page?.error||action.error)&&<p role="alert">{page?.error||action.error}</p>}
 {action.message&&<p role="status">{action.message}</p>}</>;
}
export function NotificationCenter({unread,onChanged}){
 const page=usePage('studyflow_notice_list'),action=useAction();
 function read(id,all){action.run(async()=>{
  const result=await rpc('studyflow_notice_read',{p_id:id,p_all:all});
  if(!Number.isSafeInteger(result)||result<0)throw Error('已讀結果未確認。');
  page.refresh();onChanged();return '已標記 '+result+' 則通知為已讀。';
 })}
 return <section className="panel support-panel">
  <div className="section-head"><h3>通知中心</h3><button type="button" className="text-btn" onClick={()=>{page.refresh();onChanged()}}>重新整理</button></div>
  <p>未讀通知：{unread??'—'}</p>
  <div className="manage-course-actions"><button type="button" disabled={action.busy||unread===0} onClick={()=>read(null,true)}>全部標為已讀</button></div>
  <Feedback page={page} action={action}/>
  {!page.loading&&!page.error&&!page.rows.length&&<p>目前沒有通知。</p>}
  <div className="support-list">{page.rows.map(n=><article key={n.id} className={'support-item '+(!n.is_read?'notice-unread':'')}>
   <small>{labels[n.kind]||n.kind} · {date(n.created_at)} · {n.is_read?'已讀':'未讀'}</small>
   <h4>{n.title}</h4><p>{n.message}</p>
   {!n.is_read&&<button type="button" disabled={action.busy} onClick={()=>read(n.id,false)}>標為已讀</button>}
  </article>)}</div><Pager page={page} busy={action.busy}/>
 </section>;
}
export function SupportCenter({role,onChanged}){
 const page=usePage('studyflow_support_list'),action=useAction();
 const [title,setTitle]=useState(''),[description,setDescription]=useState(''),[drafts,setDrafts]=useState({});
 const admin=role==='admin';
 function submit(e){e.preventDefault();action.run(async()=>{
  const id=await rpc('studyflow_support_create',supportFields(title,description));
  if(typeof id!=='string')throw Error('回報結果未確認，請先重新整理。');
  setTitle('');setDescription('');page.setOffset(0);page.refresh();onChanged();return '問題已提交，請在此查看處理結果。';
 })}
 function reply(row){action.run(async()=>{
  const draft=drafts[row.id]||{status:row.status,reply:row.admin_reply};
  if(await rpc('studyflow_support_reply',replyFields(row.id,draft.status,draft.reply))!==true)throw Error('找不到案件或狀態未更新。');
  setDrafts(old=>{const next={...old};delete next[row.id];return next});page.refresh();onChanged();return '案件已更新並建立通知。';
 })}
 return <section className="panel support-panel">
  <div className="section-head"><h3>{admin?'問題回報管理':'我的問題回報'}</h3><button className="text-btn" type="button" onClick={page.refresh}>重新整理</button></div>
  {!admin&&<form className="manage-course-form" onSubmit={submit}>
   <label>問題標題<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={120} required/></label>
   <label>問題描述<textarea value={description} onChange={e=>setDescription(e.target.value)} maxLength={2000} rows={4} required/></label>
   <p className="muted">不要填寫密碼、API 金鑰或不必要的個人資料。每小時最多提交 5 次。</p>
   <div className="manage-course-actions"><button disabled={action.busy} type="submit">提交問題回報</button></div>
  </form>}
  <Feedback page={page} action={action}/>
  {!page.loading&&!page.error&&!page.rows.length&&<p>目前沒有案件。</p>}
  <div className="support-list">{page.rows.map(row=>{
   const draft=drafts[row.id]||{status:row.status,reply:row.admin_reply};
   const edit=(key,value)=>setDrafts(old=>({...old,[row.id]:{...draft,[key]:value}}));
   return <article className="support-item" key={row.id}><small>{statusLabels[row.status]} · {date(row.updated_at)}</small><h4>{row.title}</h4><p>{row.description}</p>
    {row.admin_reply&&<p className="support-reply">管理員回覆：{row.admin_reply}</p>}
    {admin&&<><small>回報者：{row.user_id}</small><label>處理狀態<select value={draft.status} onChange={e=>edit('status',e.target.value)}>{Object.entries(statusLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
     <label>處理回覆<textarea rows={3} maxLength={2000} value={draft.reply} onChange={e=>edit('reply',e.target.value)}/></label>
     <div className="manage-course-actions"><button type="button" disabled={action.busy||!draft.reply.trim()} onClick={()=>reply(row)}>更新案件</button></div></>}
   </article>
  })}</div><Pager page={page} busy={action.busy}/>
 </section>;
}
export function AdminControls({userId,onChanged}){
 const [title,setTitle]=useState(''),[message,setMessage]=useState(''),[audience,setAudience]=useState('all');
 const [search,setSearch]=useState(''),[applied,setApplied]=useState(''),[role,setRole]=useState('all');
 const page=usePage('studyflow_admin_users',{p_role:role,p_search:applied}),action=useAction();
 function announce(e){e.preventDefault();if(!window.confirm('確定向目前符合條件的帳號發布公告？'))return;
  action.run(async()=>{
   const count=await rpc('studyflow_announce',announcementFields(title,message,audience));
   if(!Number.isSafeInteger(count)||count<0)throw Error('公告發布結果未確認，請勿直接重送。');
   setTitle('');setMessage('');onChanged();return '公告已發布至 '+count+' 個帳號。';
  });
 }
 function change(row){
  const next=row.role==='student'?'teacher':'student';
  if(!window.confirm('確認將 '+(row.full_name||row.id)+' 變更為'+roleLabels[next]+'？'))return;
  action.run(async()=>{
   if(await rpc('studyflow_admin_change_role',roleFields(userId,row,next))!==true)throw Error('角色未變更，請重新整理。');
   page.refresh();onChanged();return '角色已變更並留下稽核紀錄。';
  });
 }
 return <section className="panel support-panel">
  <h3>管理員營運工具</h3>
  <form className="manage-course-form" onSubmit={announce}>
   <h4>發布系統公告</h4><label>通知對象<select value={audience} onChange={e=>setAudience(e.target.value)}><option value="all">目前所有帳號</option>{Object.entries(roleLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
   <label>公告標題<input maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} required/></label>
   <label>公告內容<textarea rows={4} maxLength={2000} value={message} onChange={e=>setMessage(e.target.value)} required/></label>
   <div className="manage-course-actions"><button type="submit" disabled={action.busy}>發布公告</button></div>
  </form>
  <h4>使用者管理</h4>
  <p className="muted">只支援學生與教師角色互換，不允許新增或降級管理員。仍有課程的教師不可降級。</p>
  <form className="support-search" onSubmit={e=>{e.preventDefault();page.setOffset(0);setApplied(search.trim());page.refresh()}}>
   <input aria-label="姓名或帳號 UUID" placeholder="姓名或帳號 UUID" maxLength={120} value={search} onChange={e=>setSearch(e.target.value)}/>
   <select aria-label="角色篩選" value={role} onChange={e=>{page.setOffset(0);setRole(e.target.value)}}><option value="all">所有角色</option>{Object.entries(roleLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
   <button type="submit">查詢</button>
  </form>
  <Feedback page={page} action={action}/>
  {!page.loading&&!page.error&&!page.rows.length&&<p>找不到符合條件的帳號。</p>}
  <div className="support-list">{page.rows.map(row=><article className="support-item" key={row.id}>
   <h4>{row.full_name||'未設定姓名'}</h4><small>{roleLabels[row.role]||row.role} · {row.id}</small>
   {row.id!==userId&&['student','teacher'].includes(row.role)&&<div className="manage-course-actions"><button type="button" disabled={action.busy} onClick={()=>change(row)}>變更為{row.role==='student'?'教師':'學生'}</button></div>}
  </article>)}</div><Pager page={page} busy={action.busy}/>
 </section>;
}
