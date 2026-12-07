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
  const {title,description,teacherId,videoId,transcript=[]} = req.body;
  if(videoId && !/^[A-Za-z0-9_-]{11}$/.test(videoId)) return res.status(400).json({message:'影片 ID 不正確'});
  if(!Array.isArray(transcript)||transcript.length>2000||transcript.some(t=>!Number.isFinite(t.startSec)||t.startSec<0||typeof t.text!=='string'||!t.text.trim())) return res.status(400).json({message:'字幕格式不正確'});
  if (!title?.trim()) return res.status(400).json({message:'請輸入課程名稱'});
  const course = {id:'c'+Date.now(),title:title.trim(),description:description||'',teacherId:teacherId||'u2',status:'published'};
  if(videoId) course.videoId=videoId;
  transcript.forEach((t,i)=>segments.push({id:course.id+'-'+i,courseId:course.id,title:'影片片段 '+(i+1),startSec:Math.floor(t.startSec),text:t.text,keywords:[]}));
  courses.unshift(course); res.status(201).json(course);
});
app.post('/api/qa', (req,res) => {
  const {courseId,question,userId='u1'} = req.body;
  if (!question?.trim()) return res.status(400).json({message:'請輸入問題'});
  const normalize = value => String(value).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const query = normalize(question);
  const aliases = {
    '主鍵':['primary key','pk','主索引鍵'], '外鍵':['foreign key','fk','外部索引鍵'],
    '資料庫':['database'], '資料表':['table'], '欄位':['column'], '資料列':['row'],
    '交換器':['switch','交換機'], 'MAC':['mac address','實體位址','物理位址'],
    'MAC Table':['mac address table','mac位址表','mac表'], '網卡':['網路介面卡','nic'],
    '轉送':['轉發','forwarding'], 'ORDER BY':['排序'], 'WHERE':['篩選條件','過濾條件'],
    'SELECT':['選取資料','選擇資料']
  };
  const pool = segments.filter(s=>s.courseId===courseId);
  const overview = /^(這堂課|這門課|本課程)?(的)?(核心觀念|重點|摘要|概念|內容)(是什麼|有哪些|整理)?$/.test(query);
  const ranked = pool.map(s=>{
    const concepts = [...new Set([...s.keywords, ...(s.id==='s3'?['ORDER BY']:[])])];
    const hits = concepts.filter(k=>[k,...(aliases[k]||[])].some(v=>{
      const n=normalize(v);
      return n.length>=2 && ( /^[a-z0-9]+$/i.test(v) ? new RegExp('(?:^|[^a-z0-9])'+v.toLowerCase()+'(?:$|[^a-z0-9])','i').test(question.normalize('NFKC')) : query.includes(n));
    }));
    const clean=query.replace(/什麼是|是什麼|有什麼|請解釋|如何|怎麼|功能|用途/g,'');
    const body=normalize(s.text);
    const grams=[...new Set(Array.from({length:Math.max(0,clean.length-1)},(_,i)=>clean.slice(i,i+2)))];
    const overlap=grams.filter(g=>body.includes(g)).length;
    const score = hits.reduce((sum,k)=>sum+normalize(k).length+4,0)+(overlap>=2?overlap:0);
    return {...s,score,hits};
  }).filter(s=>s.score>0).sort((a,b)=>b.score-a.score||a.startSec-b.startSec);
  const best = overview ? pool.slice().sort((a,b)=>a.startSec-b.startSec) : ranked.slice(0,2);
  const timestamp = sec => Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
  const answer = best.length
    ? '依照課程逐字稿：'+best.map(s=>'【'+timestamp(s.startSec)+' '+s.title+'】'+s.text).join(' ')+'（以上為課程片段引用。）'
    : '目前提供的課程逐字稿找不到足夠依據回答這個問題。請換個問法，或先查看課程影片。';
  const record={id:'q'+Date.now(),courseId,userId,question,answer,status:best.length?'answered':'no_match',citations:best.map(({id,title,startSec,text})=>({segmentId:id,title,startSec,text})),createdAt:new Date().toISOString()};
  questions.unshift(record); res.json(record);
});
app.get('/api/admin/overview', (_req,res)=>res.json({users:users.length,courses:courses.length,questions:questions.length,roles:{student:users.filter(u=>u.role==='student').length,teacher:users.filter(u=>u.role==='teacher').length,admin:users.filter(u=>u.role==='admin').length}}));

const port=process.env.PORT||4000;
app.listen(port,()=>console.log(`StudyFlow API listening on ${port}`));
