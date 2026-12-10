import React, { useMemo, useState } from 'react';
import { buildStudyMaterials } from './studyMaterials.js';

export default function StudyMaterials({ course, onPlay }) {
  const [videoId,setVideoId]=useState('');
  const [tab,setTab]=useState('summary');
  const [answers,setAnswers]=useState({});
  const [graded,setGraded]=useState(false);
  const materials=useMemo(()=>buildStudyMaterials(course.transcripts,videoId),[course.transcripts,videoId]);
  const questions=materials.questions;
  const answered=questions.filter(q=>Number.isInteger(answers[q.id])).length;
  const score=questions.filter(q=>answers[q.id]===q.correctIndex).length;
  const playable=id=>course.videos.some(v=>v.id===id);
  const time=seconds=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');

  function reset() {setAnswers({});setGraded(false);}
  return <section className="panel study-materials">
    <h3>智慧複習中心</h3>
    <p className="muted">由課程逐字稿與教師提供的關鍵字自動整理，不需外部 AI 服務。</p>
    <label>學習範圍
      <select value={videoId} onChange={e=>{setVideoId(e.target.value);reset();}}>
        <option value="">整門課程</option>
        {course.videos.map(v=><option value={v.id} key={v.id}>{v.title}</option>)}
      </select>
    </label>
    <div className="study-tabs" aria-label="複習模式">
      <button type="button" aria-pressed={tab==='summary'} onClick={()=>setTab('summary')}>教材重點</button>
      <button type="button" aria-pressed={tab==='quiz'} onClick={()=>setTab('quiz')}>自動測驗</button>
    </div>
    {tab==='summary' ? <>
      <p className="muted">按時間順序摘錄教材片段，並非完整生成式摘要。</p>
      {materials.summary.length===0 ? <p>此範圍尚未建立教材片段。</p> :
        materials.summary.map(s=><article key={s.segmentId} className="study-source">
          <b>{s.title}</b>
          <p>{s.excerpt}{s.truncated?'…':''}</p>
          <button type="button" disabled={!playable(s.videoId)} onClick={()=>onPlay(s.videoId,s.startSec)}>回看影片 · {time(s.startSec)}</button>
        </article>)}
      {materials.summaryLimited && <p className="muted">目前展示前 {materials.summary.length} 個片段，共 {materials.totalSegments} 個。可切換單部影片查看。</p>}
    </> : <>
      <p className="muted">選擇最符合教材原文的填空詞彙。作答結果僅保留於本頁，不會寫入成績。</p>
      {!questions.length ? <p>可用關鍵字或教材不足，暫時無法生成四選一測驗。</p> : <>
        <p>{answered} / {questions.length} 題已作答</p>
        {questions.map((q,i)=><fieldset key={q.id} className="study-question">
          <legend>第 {i+1} 題</legend>
          <p>{q.prompt}</p>
          {q.options.map((option,j)=><label key={j} className="study-choice">
            <input type="radio" disabled={graded} name={'study-'+q.id} checked={answers[q.id]===j} onChange={()=>setAnswers(old=>({...old,[q.id]:j}))}/>
            <span>{option}</span>
          </label>)}
          {graded && <div className="study-explanation" role="status">
            <b>{answers[q.id]===q.correctIndex?'答對了':'需要再複習'} · 正解：{q.options[q.correctIndex]}</b>
            <p>{q.explanation}</p>
            <button type="button" disabled={!playable(q.videoId)} onClick={()=>onPlay(q.videoId,q.startSec)}>回看教材 · {time(q.startSec)}</button>
          </div>}
        </fieldset>)}
        {graded ? <><p role="status"><b>測驗結果：{score} / {questions.length}</b></p><button type="button" onClick={reset}>重新作答</button></> :
          <button type="button" disabled={answered!==questions.length} onClick={()=>setGraded(true)}>提交測驗</button>}
      </>}
    </>}
  </section>;
}
