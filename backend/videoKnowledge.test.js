import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSemanticSearch } from './src/semanticSearch.js';
import { createSpeechTranscriber, normalizeSpeechSegments } from './src/speechTranscription.js';

const vector=Array.from({length:1536},(_,i)=>i===0?1:0);
const env={STUDYFLOW_EMBEDDING_ENABLED:'true',STUDYFLOW_EMBEDDING_COURSES:'c',STUDYFLOW_STT_ENABLED:'true',STUDYFLOW_STT_COURSES:'c',OPENAI_API_KEY:'mock'};
const fallback={status:'no_match',mode:'retrieval',citations:[],answer:'none'};
const db={rpc:async name=>({data:name==='studyflow_embedding_pending'?[{transcript_id:'t',content:'教材',source_hash:'hash'}]:name==='studyflow_embedding_store'?true:[{segment_id:'t',video_id:'v',title:'SQL',start_seconds:5,content:'資料庫',similarity:.8}]})};
const embeddingFetch=async(url,req)=>{
  assert.equal(url,'https://api.openai.com/v1/embeddings');
  const body=JSON.parse(req.body);assert.equal(body.dimensions,1536);
  return {ok:true,json:async()=>({data:body.input.map((_,index)=>({index,embedding:vector})).reverse()})};
};
const semantic=opts=>createSemanticSearch({env,fetcher:embeddingFetch,timeoutSignal:()=>undefined,...opts});
test('disabled and unapproved course never call provider',async()=>{
  const fetcher=()=>{throw Error('unexpected fetch');};
  assert.equal((await semantic({env:{},fetcher}).index(db,'c')).status,'disabled');
  assert.equal(await semantic({fetcher}).search(db,'other','query',fallback),fallback);
});
test('indexes valid embeddings and preserves real citation',async()=>{
  assert.equal((await semantic({}).index(db,'c')).indexed,1);
  const r=await semantic({}).search(db,'c','query',fallback);
  assert.equal(r.retrieval,'hybrid');assert.equal(r.citations[0].segmentId,'t');
});
test('invalid dimensions and network failures fall back',async()=>{
  for(const fetcher of [async()=>{throw Error('network')},async()=>({ok:true,json:async()=>({data:[{index:0,embedding:[1]}]})})]){
    const r=await semantic({fetcher}).search(db,'c','query',fallback);
    assert.equal(r.semanticUnavailable,true);assert.equal(r.answer,fallback.answer);
  }
});
test('overview stays chronological',async()=>{
  assert.equal(await semantic({fetcher:()=>{throw Error('unexpected fetch')}}).search(db,'c','請整理這堂課的重點',fallback),fallback);
});
const course={id:'c',teacher_id:'t'},video={course_id:'c',storage_path:'t/c/lesson.mp4'};
const makeSpeech=opts=>createSpeechTranscriber({env,timeoutSignal:()=>undefined,makeForm:()=>({append(){}}),now:()=>1000,
  fetcher:async()=>({ok:true,json:async()=>({segments:[{start:.5,end:2.3,text:'主鍵'},{start:3,end:5,text:'外鍵'}]})}),...opts});
const storage=size=>({storage:{from:()=>({download:async()=>({data:{size}})})}});
test('speech requires explicit enablement, consent and correct private path',async()=>{
  assert.equal((await makeSpeech({env:{}})(null,course,video,true)).status,'disabled');
  assert.equal((await makeSpeech({})(null,course,video,false)).status,'consent_required');
  assert.equal((await makeSpeech({})(null,course,{...video,storage_path:'other/c/a.mp4'},true)).status,'private_mp4_required');
});
test('speech returns review-only timestamped preview and rate limit',async()=>{
  const run=makeSpeech({});
  const result=await run(storage(100),course,video,true);
  assert.equal(result.status,'preview');assert.equal(result.segments[0].start_seconds,0);assert.equal(result.segments[0].end_seconds,5);
  assert.equal((await run(storage(100),course,video,true)).status,'rate_limited');
});
test('speech rejects oversized media and malformed timestamps',async()=>{
  assert.equal((await makeSpeech({})(storage(20_000_001),course,video,true)).status,'too_large');
  assert.throws(()=>normalizeSpeechSegments([{start:2,end:1,text:'bad'}]));
});
