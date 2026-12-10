// Runs ONLY against the disposable loopback Supabase stack in CI.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {chromium} from 'playwright';

const url=process.env.VITE_SUPABASE_URL;
const api='http://127.0.0.1:4000/api';
const site='http://127.0.0.1:5173';
assert(url && /^http:\/\/127\.0\.0\.1:\d+$/.test(url),'Local Supabase only');
const publicKey=process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const serviceKey=process.env.LOCAL_TEST_SERVICE_ROLE_KEY;
assert(publicKey&&serviceKey,'Disposable local keys required');
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const service=createClient(url,serviceKey,options);
const ok=(result,label)=>{assert(!result.error,label+(result.error?' ['+(result.error.code||result.error.status||'error')+']':''));return result.data};
const pass=label=>console.log('PASS '+label);
const prefix=randomUUID().slice(0,8);
async function account(role,name){
 const email=prefix+'-'+name+'@example.test';
 const password=randomBytes(24).toString('hex');
 const data=ok(await service.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{full_name:name}}),'create '+name);
 const id=data.user.id;
 ok(await service.from('profiles').update({role}).eq('id',id).select('id').single(),'set local role');
 const client=createClient(url,publicKey,options);
 const login=ok(await client.auth.signInWithPassword({email,password}),'sign in '+name);
 assert(login.session?.access_token);
 return {id,email,password,client,token:login.session.access_token};
}
async function request(actor,path,method='GET',body){
 return fetch(api+path,{method,headers:{...(actor?{Authorization:'Bearer '+actor.token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
}
const teacher=await account('teacher','Teacher'),student=await account('student','Student'),outsider=await account('student','Outsider'),admin=await account('admin','Admin');
pass('Real Supabase Auth sign-in for all four disposable accounts');
for(const [actor,role] of [[teacher,'teacher'],[student,'student'],[outsider,'student'],[admin,'admin']]){
 const response=await request(actor,'/auth/me');assert.equal(response.status,200);
 assert.equal((await response.json()).user.role,role);
}
assert.equal((await request(null,'/courses')).status,401);
pass('Express JWT authentication and three database-backed roles');
const courseId=randomUUID(),videoId=randomUUID(),storagePath=teacher.id+'/'+courseId+'/'+videoId+'.mp4';
ok(await teacher.client.from('courses').insert({id:courseId,teacher_id:teacher.id,title:'CI SQL Course',description:'Temporary test lesson',is_published:true}),'teacher create course');
assert.equal(ok(await teacher.client.rpc('studyflow_enroll_student',{p_course_id:courseId,p_student_id:student.id}),'enroll student'),true);
const content=new Uint8Array([0,0,0,24,102,116,121,112]); // Storage access fixture, NOT a playable video.
ok(await teacher.client.storage.from('course-videos').upload(storagePath,content,{contentType:'video/mp4',upsert:false}),'teacher upload fixture');
ok(await teacher.client.from('videos').insert({id:videoId,course_id:courseId,title:'CI SQL Video',storage_path:storagePath,duration_seconds:60}),'video metadata');
const segments=ok(await teacher.client.rpc('studyflow_add_transcript',{p_course_id:courseId,p_video_id:videoId,p_title:'SQL 主鍵',p_content:'主鍵用於唯一識別每筆資料。',p_start_seconds:0,p_end_seconds:20,p_keywords:['主鍵','SQL']}),'teacher transcript');
assert.equal(segments.length,1);
assert.equal((await request(outsider,'/courses/'+courseId+'/videos/'+videoId+'/playback')).status,403);
const signed=await request(student,'/courses/'+courseId+'/videos/'+videoId+'/playback');
assert.equal(signed.status,200);
const signedUrl=(await signed.json()).url;
assert.equal(new URL(signedUrl).origin,new URL(url).origin);
const bytes=await fetch(signedUrl);assert(bytes.ok);assert.equal((await bytes.arrayBuffer()).byteLength,content.byteLength);
assert((await outsider.client.storage.from('course-videos').createSignedUrl(storagePath,60)).error);
pass('Private Storage upload, enrolled signed URL and outsider rejection (byte fixture)');
const question=await request(student,'/qa','POST',{courseId,question:'主鍵是什麼？'});
assert.equal(question.status,200);
const answer=await question.json();assert(answer.answer.includes('唯一識別'));assert.equal(answer.historySaved,true);
assert.equal((await request(outsider,'/qa','POST',{courseId,question:'主鍵是什麼？'})).status,403);
assert.equal((await request(student,'/admin/overview')).status,403);
assert.equal((await request(admin,'/admin/overview')).status,200);
pass('Real transcript QA, history write and admin/outsider authorization');
const clip=ok(await teacher.client.rpc('studyflow_short_clip_save',{p_id:null,p_course_id:courseId,p_video_id:videoId,p_title:'CI clip',p_category:'SQL',p_description:'Test',p_script:'主鍵',p_start:0,p_end:20}),'save clip');
assert.equal(ok(await teacher.client.rpc('studyflow_short_clip_submit',{p_id:clip}),'submit clip'),true);
assert(!ok(await student.client.rpc('studyflow_short_clip_list',{p_offset:0}),'student pending list').some(x=>x.id===clip));
assert((await student.client.rpc('studyflow_short_clip_review',{p_id:clip,p_decision:'approved',p_comment:''})).error);
assert.equal(ok(await admin.client.rpc('studyflow_short_clip_review',{p_id:clip,p_decision:'approved',p_comment:''}),'approve clip'),true);
assert(ok(await student.client.rpc('studyflow_short_clip_list',{p_offset:0}),'student approved list').some(x=>x.id===clip));
assert(!ok(await outsider.client.rpc('studyflow_short_clip_list',{p_offset:0}),'outsider list').some(x=>x.id===clip));
pass('Short clip moderation and enrollment visibility');
const caseId=ok(await student.client.rpc('studyflow_support_create',{p_title:'CI support',p_description:'Temporary case'}),'support create');
assert(!ok(await outsider.client.rpc('studyflow_support_list',{p_offset:0}),'other support cases').some(x=>x.id===caseId));
assert.equal(ok(await admin.client.rpc('studyflow_support_reply',{p_id:caseId,p_status:'resolved',p_reply:'CI reply'}),'support reply'),true);
assert(ok(await student.client.rpc('studyflow_support_list',{p_offset:0}),'student support cases').some(x=>x.id===caseId&&x.status==='resolved'));
assert(ok(await student.client.rpc('studyflow_notice_count'),'student notifications')>0);
assert((await student.client.rpc('studyflow_admin_change_role',{p_target:student.id,p_role:'teacher'})).error);
assert((await student.client.rpc('studyflow_line_transcripts',{p_line_id:'U'+'a'.repeat(32),p_course_id:courseId})).error);
pass('Support isolation, automatic notification, restricted role and LINE RPC');
const browser=await chromium.launch({headless:true});
try {
 for(const [actor,heading,nav] of [[student,'我的學習總覽','LINE 智慧助教'],[teacher,'我的教學總覽','課程管理'],[admin,'系統營運總覽','系統管理']]){
  const context=await browser.newContext({viewport:{width:390,height:844}});
  try{
   const page=await context.newPage();
   await page.goto(site,{waitUntil:'domcontentloaded'});
   await page.locator('input[type=email]').fill(actor.email);
   await page.locator('input[type=password]').fill(actor.password);
   await page.getByRole('button',{name:'登入',exact:true}).click();
   await page.getByRole('heading',{name:heading,exact:true}).waitFor({timeout:30000});
   const button=page.locator('.sidebar').getByRole('button',{name:nav,exact:true});
   assert(await button.isVisible());
   await button.click();
   if(actor===student) await page.getByRole('heading',{name:'LINE AI 智慧助教',exact:true}).waitFor();
   if(actor===teacher) await page.locator('.course-management').waitFor();
   if(actor===admin) await page.getByRole('heading',{name:'管理員營運工具',exact:true}).waitFor();
   await page.locator('.sidebar').getByRole('button',{name:'登出',exact:true}).click();
   await page.locator('input[type=email]').waitFor();
   pass('Real mobile browser login, role navigation and logout: '+heading);
  }finally{await context.close()}
 }
}finally{await browser.close()}
