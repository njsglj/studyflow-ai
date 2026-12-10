import assert from 'node:assert/strict';
import {test} from 'node:test';
import {clipFields,draftClipScript,clipRpc} from './src/shortClips.js';
const draft={courseId:'c',videoId:'v',title:' SQL ',category:'資料庫',start:'10',end:'70'};
test('valid 60-second clip draft normalizes title',()=>{
  const fields=clipFields(draft);
  assert.equal(fields.p_title,'SQL');assert.equal(fields.p_start,10);assert.equal(fields.p_end,70);assert.equal(fields.p_id,null);
});
test('reject invalid ranges and missing fields',()=>{
  for(const patch of [{end:'71'},{start:''},{end:'10'},{title:''},{videoId:''},{start:'-1'},{end:'20.1'}])
    assert.throws(()=>clipFields({...draft,...patch}));
});
test('existing draft id is retained for edits',()=>assert.equal(clipFields({...draft,id:'existing'}).p_id,'existing'));
test('script only uses selected video and requested timestamp interval',()=>{
  const rows=[{videoId:'v',startSec:10,text:'主鍵'},{videoId:'other',startSec:11,text:'其他影片'},{videoId:'v',startSec:70,text:'超出範圍'}];
  assert.equal(draftClipScript(rows,'v',10,70),'【0:10】主鍵');
  assert.equal(draftClipScript(rows,'v',0,5),'');
});
test('script length capped and no sources yields empty draft',()=>{
  assert.equal(draftClipScript([{videoId:'v',startSec:0,text:'字'.repeat(3000)}],'v',0,30).length,2000);
  assert.equal(draftClipScript(null,'v',0,30),'');
});
test('RPC passes clip parameters without inventing success',async()=>{
  const result=await clipRpc({rpc:async(name,params)=>{
    assert.equal(name,'studyflow_short_clip_submit');assert.deepEqual(params,{p_id:'clip'});
    return {data:false};
  }},'studyflow_short_clip_submit',{p_id:'clip'});
  assert.equal(result,false);
});
test('RPC reports permission and invalid source errors',async()=>{
  await assert.rejects(clipRpc({rpc:async()=>({error:{code:'42501'}})},'x',{}),/權限/);
  await assert.rejects(clipRpc({rpc:async()=>({error:{code:'22023'}})},'x',{}),/規格/);
});
