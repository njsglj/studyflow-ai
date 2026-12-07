import express from 'express';
import cors from 'cors';
import { courses, users, segments, questions } from './store.js';

const app = express();
const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map(origin => origin.trim())
  : true;
app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

const safeUser = ({id,name,email,role}) => ({id,name,email,role});

app.get('/api/health', (_req,res) => res.json({ok:true, service:'StudyFlow API'}));
app.post('/api/auth/demo-login', (req,res) => {
  const user = users.find(u => u.email.toLowerCase() === String(req.body.email || '').toLowerCase());
  if (!user) return res.status(401).json({message:'找不到示範帳號'});
  res.json({user:safeUser(user), token:'demo-token-'+user.id, demo:true});
});
app.get('/api/courses', (_req,res) => res.json(courses));
app.get('/api/courses/:id', (req,res) => {
  const course = courses.find(c => c.id === req.params.id);
  if (!course) return res.status(404).json({message:'課程不存在'});
  res.json({...course, videos:segments.filter(s=>s.courseId===course.id)});
});
app.post('/api/courses', (req,res) => {
  const {title,description,teacherId} = req.body;
  if (!title?.trim()) return res.status(400).json({message:'請輸入課程名稱'});
  const course = {id:'c'+Date.now(),title:title.trim(),description:description||'',teacherId:teacherId||'u2',status:'published'};
  courses.unshift(course); res.status(201).json(course);
});
app.post('/api/qa', (req,res) => {
  const {courseId,question,userId='u1'} = req.body;
  if (!question?.trim()) return res.status(400).json({message:'請輸入問題'});
  const terms = question.toLowerCase().split(/[\s，。？！、]+/).filter(Boolean);
  const ranked = segments.filter(s=>s.courseId===courseId).map(s=>{
    const text=(s.text+' '+s.keywords.join(' ')).toLowerCase();
    return {...s,score:terms.reduce((n,t)=>n+(text.includes(t)?1:0),0)};
  }).filter(s=>s.score>0).sort((a,b)=>b.score-a.score);
  const best = ranked.slice(0,2);
  const answer = best.length
    ? `依照課程逐字稿，相關內容是：${best.map(s=>s.text).join('；')}。建議回到影片片段確認教師完整說明。`
    : '目前提供的課程逐字稿找不到足夠依據回答這個問題。請換個問法，或先查看課程影片。';
  const record={id:'q'+Date.now(),courseId,userId,question,answer,status:best.length?'answered':'no_match',citations:best.map(({id,title,startSec,text})=>({segmentId:id,title,startSec,text})),createdAt:new Date().toISOString()};
  questions.unshift(record); res.json(record);
});
app.get('/api/admin/overview', (_req,res)=>res.json({users:users.length,courses:courses.length,questions:questions.length,roles:{student:users.filter(u=>u.role==='student').length,teacher:users.filter(u=>u.role==='teacher').length,admin:users.filter(u=>u.role==='admin').length}}));

const port=process.env.PORT||4000;
app.listen(port,()=>console.log(`StudyFlow API listening on ${port}`));
