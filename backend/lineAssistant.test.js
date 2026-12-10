import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHmac} from 'node:crypto';
import {createLineAssistant} from './src/lineAssistant.js';
import {createLineWebhook,verifyLineSignature} from './src/lineWebhook.js';
const id='U'+'a'.repeat(32),bot='U'+'b'.repeat(32);
const event=text=>({source:{type:'user',userId:id},type:'message',message:{type:'text',text},replyToken:'mock',timestamp:1000,webhookEventId:'event1'});
const env={STUDYFLOW_LINE_ENABLED:'true',LINE_CHANNEL_SECRET:'mock-secret',LINE_CHANNEL_ACCESS_TOKEN:'mock-token',LINE_BOT_USER_ID:bot,STUDYFLOW_SITE_URL:'https://example.test/',STUDYFLOW_LINE_COURSES:'c'};
function fixture(linked=true){
 const calls=[];
 const db={rpc:async(name,p)=>{calls.push([name,p]);return {data:name.endsWith('is_linked')?linked:name.endsWith('courses')?[{id:'c',title:'SQL'},{id:'private',title:'未授權'}]:name.endsWith('transcripts')?[{id:'s',video_id:'v',title:'主鍵',content:'教材',start_seconds:120}]:name.endsWith('notice_summary')?3:true}}};
 const run=createLineAssistant({db,hash:()=> 'hash',newCode:()=> 'mock-code',siteUrl:env.STUDYFLOW_SITE_URL,allowedCourses:['c'],answerFromTranscripts:p=>({answer:p[0].text,citations:[{title:p[0].title,startSec:p[0].startSec}]})});
 return {calls,db,run};
}
test('signature accepts exact bytes only',()=>{
 const raw=Buffer.from('{"events":[]}');
 const sig=createHmac('sha256',env.LINE_CHANNEL_SECRET).update(raw).digest('base64');
 assert(verifyLineSignature(raw,sig,env.LINE_CHANNEL_SECRET));
 assert(!verifyLineSignature(Buffer.from('{"events": []}'),sig,env.LINE_CHANNEL_SECRET));
 assert(!verifyLineSignature(raw,sig,'wrong'));
 assert(!verifyLineSignature(raw,'invalid',env.LINE_CHANNEL_SECRET));
});
test('disabled webhook and missing configuration do not start',()=>{
 assert.equal(createLineWebhook({env:{}}),null);
 assert.equal(createLineWebhook({env:{STUDYFLOW_LINE_ENABLED:'true'}}),null);
});
test('group messages never query the database',async()=>{
 const {run,calls}=fixture();
 assert.equal(await run({...event('課程'),source:{type:'group'}}),null);assert.equal(calls.length,0);
});
test('binding stores hash, never plaintext',async()=>{
 const {run,calls}=fixture();assert.match(await run(event('綁定')),/mock-code/);
 assert.deepEqual(calls.at(-1),['studyflow_line_issue',{p_line_id:id,p_hash:'hash'}]);
});
test('only approved courses appear and question cites original timestamp',async()=>{
 const {run,calls}=fixture();const list=await run(event('課程'));
 assert.match(list,/SQL/);assert(!list.includes('未授權'));
 assert.match(await run(event('問 1 主鍵')),/2:00/);assert.equal(calls.at(-1)[1].p_course_id,'c');
 const before=calls.filter(x=>x[0].endsWith('transcripts')).length;
 await run(event('問 2 主鍵'));
 assert.equal(calls.filter(x=>x[0].endsWith('transcripts')).length,before);
});
test('unbound student cannot access course content',async()=>{
 const {run,calls}=fixture(false);assert.match(await run(event('問 1 主鍵')),/請先/);
 assert(!calls.some(x=>x[0].endsWith('transcripts')));
});
test('notification summary and unlink use exact LINE identity',async()=>{
 const {run,calls}=fixture();assert.match(await run(event('通知')),/3 則/);
 assert.match(await run(event('解除綁定')),/已解除/);
 assert.deepEqual(calls.at(-1),['studyflow_line_forget',{p_line_id:id}]);
});
test('webhook rejects bad signatures and deduplicates before reply',async()=>{
 let claimed=false,replies=0;
 const db={rpc:async(name)=>{assert.equal(name,'studyflow_line_event');if(claimed)return {data:false};claimed=true;return {data:true}}};
 const webhook=createLineWebhook({env,db,now:()=>1000,fetcher:async(url,req)=>{
  assert.equal(url,'https://api.line.me/v2/bot/message/reply');assert.equal(JSON.parse(req.body).replyToken,'mock');replies++;return {ok:true};
 }});
 const raw=Buffer.from(JSON.stringify({destination:bot,events:[event('說明')]}));
 const sig=createHmac('sha256',env.LINE_CHANNEL_SECRET).update(raw).digest('base64');
 const send=async(signature)=>{let status;await webhook({body:raw,get:()=>signature},{set(){},sendStatus(n){status=n}});return status};
 assert.equal(await send('bad'),401);assert.equal(replies,0);
 assert.equal(await send(sig),200);assert.equal(await send(sig),200);assert.equal(replies,1);
});
