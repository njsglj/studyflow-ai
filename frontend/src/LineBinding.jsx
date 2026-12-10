import React,{useEffect,useRef,useState} from 'react';
import {supabase} from './supabase';
import {adminRpc} from './adminSupport.js';
const rpc=(name,params)=>adminRpc(supabase,name,params);
export default function LineBinding({userId}){
 const [linked,setLinked]=useState(null),[code,setCode]=useState(''),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[message,setMessage]=useState(''),[revision,setRevision]=useState(0);
 const pending=useRef(false);
 useEffect(()=>{
  let active=true;setLinked(null);setError('');
  rpc('studyflow_line_status').then(v=>{if(typeof v!=='boolean')throw Error('無法確認綁定狀態。');if(active)setLinked(v)})
   .catch(e=>{if(active)setError(e.message)});
  return()=>{active=false};
 },[userId,revision]);
 async function action(fn){
  if(pending.current)return;pending.current=true;setBusy(true);setError('');setMessage('');
  try{setMessage(await fn())}catch(e){setError(e.message||'綁定操作失敗。')}
  finally{pending.current=false;setBusy(false);setRevision(n=>n+1)}
 }
 function bind(e){
  e.preventDefault();
  const value=code.trim().toLowerCase();
  if(!/^[0-9a-f]{32}$/.test(value)){setError('請輸入 LINE 私聊中取得的 32 位驗證碼。');return}
  if(!window.confirm('只可使用你本人 LINE 私聊收到的驗證碼。綁定後 LINE 可讀取你的已修課教材及未讀通知數量；確認同意？'))return;
  action(async()=>{
   const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
   const hash=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
   setCode('');
   if(await rpc('studyflow_line_bind',{p_hash:hash})!==true)throw Error('驗證碼失效、已使用或帳號已有綁定，請重新確認。');
   return 'LINE 帳號已綁定。';
  });
 }
 function unlink(){
  if(!window.confirm('確定解除 LINE 與此網站帳號的連結？'))return;
  action(async()=>{
   const result=await rpc('studyflow_line_unlink');
   if(typeof result!=='boolean')throw Error('解除結果未確認。');
   setCode('');return result?'已解除綁定。':'目前沒有帳號連結。';
  });
 }
 return <section className="panel support-panel">
  <h3>LINE AI 智慧助教</h3>
  <p>綁定後，可在 LINE 私人聊天室查詢已修課教材。請勿將驗證碼轉傳給他人。</p>
  <p>綁定狀態：{linked===null?'尚未確認':linked?'已綁定':'未綁定'}</p>
  <div className="manage-course-actions"><button type="button" disabled={busy} onClick={()=>setRevision(n=>n+1)}>重新整理狀態</button></div>
  {linked===false&&<form className="manage-course-form" onSubmit={bind}>
   <p>向已設定完成的 StudyFlow LINE 官方帳號傳送「綁定」，取得五分鐘內有效的驗證碼。官方帳號尚未上線時請勿使用其他帳號的驗證碼。</p>
   <label>一次性驗證碼<input type="password" autoComplete="off" spellCheck={false} maxLength={32} value={code} onChange={e=>setCode(e.target.value)} required/></label>
   <div className="manage-course-actions"><button type="submit" disabled={busy}>確認綁定</button></div>
  </form>}
  {linked===true&&<div className="manage-course-actions"><button type="button" disabled={busy} onClick={unlink}>解除綁定</button></div>}
  {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
  <div className="support-item"><h4>LINE 指令</h4><p>課程：列出已修讀課程</p><p>問 1 什麼是主鍵？：詢問課程清單第 1 門</p><p>通知：查詢未讀站內通知數</p><p>解除綁定：取消連結</p></div>
  <p className="muted">目前採教材文字檢索。LINE 不是私人資料的永久儲存工具，解除綁定不會刪除既有聊天訊息。</p>
 </section>;
}
