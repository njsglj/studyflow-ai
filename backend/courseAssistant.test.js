import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerFromTranscripts } from './src/courseAnswer.js';
import { createCourseAssistant } from './src/courseAssistant.js';

const pool = [
  {id:'a',videoId:'v',title:'SQL',startSec:10,text:'SELECT 可讀取指定資料。主鍵識別資料列。',keywords:['SELECT']},
  {id:'b',videoId:'v',title:'索引',startSec:30,text:'索引可以加速查詢。',keywords:[]},
  {id:'c',videoId:'v',title:'Java',startSec:60,text:'constructor 初始化物件。',keywords:null}
];
test('legacy SELECT query retains real citation', () => assert.equal(answerFromTranscripts(pool,'SELECT 是什麼？').citations[0].segmentId,'a'));
test('Chinese transcript body matches without keywords', () => assert.equal(answerFromTranscripts(pool,'索引如何運作？').citations[0].segmentId,'b'));
test('bilingual terminology matches constructor', () => assert.equal(answerFromTranscripts(pool,'建構子的用途？').citations[0].segmentId,'c'));
test('unrelated and empty corpus yield no match', () => {
  assert.equal(answerFromTranscripts(pool,'法國首都是哪裡？').status,'no_match');
  assert.equal(answerFromTranscripts([],'主鍵').status,'no_match');
});
test('overview excludes duplicates and bounds citations', () => {
  assert.equal(answerFromTranscripts([...pool,...pool],'請整理這堂課的重點').citations.length,3);
  assert.equal(answerFromTranscripts(Array.from({length:20},(_,i)=>({...pool[0],id:String(i)})),'請整理這堂課的重點').citations.length,6);
});

const env = { STUDYFLOW_AI_ENABLED:'true', STUDYFLOW_AI_ALLOWED_COURSES:'c1', OPENAI_API_KEY:'mock-not-real', STUDYFLOW_AI_MODEL:'mock-model' };
const fallback = answerFromTranscripts(pool,'SELECT');
const reply = value => ({ ok:true, json:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}]}) });
const make = options => createCourseAssistant({timeoutSignal:()=>undefined,...options});
test('provider disabled, unapproved course, no match never invoke external service', async () => {
  let calls=0;
  const fetcher=async()=>{calls++;return reply({answer:'回答',sources:[1]});};
  assert.equal(await make({env:{},fetcher})('c1','question',fallback),fallback);
  assert.equal(await make({env,fetcher})('c2','question',fallback),fallback);
  assert.equal((await make({env,fetcher})('c1','question',{...fallback,status:'no_match'})).status,'no_match');
  assert.equal(calls,0);
});
test('valid generated answer preserves local citation and minimal payload', async () => {
  const result=await make({env,fetcher:async(url,req)=>{
    assert.equal(url,'https://api.openai.com/v1/responses');
    const body=JSON.parse(req.body);
    assert.equal(body.store,false);
    assert(!body.input.includes('segmentId'));
    return reply({answer:'回答',sources:[1]});
  }})('c1','question',fallback);
  assert.equal(result.mode,'generated');
  assert.deepEqual(result.citations,[fallback.citations[0]]);
});
test('invalid citations and network failures retain original answer', async () => {
  for(const fetcher of [async()=>reply({answer:'bad',sources:[9]}),async()=>{throw Error('network');}]){
    const result=await make({env,fetcher})('c1','question',fallback);
    assert.equal(result.mode,'retrieval');
    assert.equal(result.generationUnavailable,true);
    assert.equal(result.answer,fallback.answer);
  }
});
test('per-process hourly generation cap', async () => {
  let requests=0;
  const run=make({env,now:()=>1000,fetcher:async()=>{requests++;return reply({answer:'ok',sources:[1]});}});
  for(let i=0;i<30;i++)assert.equal((await run('c1','question',fallback)).mode,'generated');
  assert.equal((await run('c1','question',fallback)).generationUnavailable,true);
  assert.equal(requests,30);
});


test('real staging fixture finds video seek citation despite Chinese segmentation', () => {
  const sample = [{id:'seek-segment',videoId:'seek-video',title:'引用時間測試',text:'這是用於驗收引用跳轉的合成測試片段。點選引用可跳到影片的第 15 秒。',keywords:['引用','跳轉','測試'],startSec:15}];
  for (const question of ['如何跳轉？','怎麼跳到影片？','如何跳至影片？','how to seek?','如何跳转？']) {
    const result=answerFromTranscripts(sample,question);
    assert.equal(result.status,'answered',question);
    assert.equal(result.citations[0].videoId,'seek-video',question);
    assert.equal(result.citations[0].startSec,15,question);
  }
  assert.equal(answerFromTranscripts(sample,'法國首都是哪裡？').status,'no_match');
});
