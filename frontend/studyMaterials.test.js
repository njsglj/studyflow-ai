import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildStudyMaterials } from './src/studyMaterials.js';

const sample=[
{id:'1',videoId:'v',startSec:10,title:'主鍵',text:'主鍵用於唯一識別每筆資料。',keywords:['主鍵']},
{id:'2',videoId:'v',startSec:20,title:'外鍵',text:'外鍵建立資料表之間的關聯。',keywords:['外鍵']},
{id:'3',videoId:'v',startSec:30,title:'索引',text:'索引可以加速查詢。',keywords:['索引']},
{id:'4',videoId:'v',startSec:40,title:'交易',text:'交易可以維持資料一致性。',keywords:['交易']}
];
test('summary uses original text and preserves timestamps',()=>{
  const m=buildStudyMaterials(sample);
  assert.equal(m.summary[0].excerpt,sample[0].text);
  assert.equal(m.summary[0].startSec,10);
});
test('cloze quiz has a sourced correct answer',()=>{
  const m=buildStudyMaterials(sample);
  assert.equal(m.questions.length,4);
  assert.equal(m.questions[0].options[m.questions[0].correctIndex],'主鍵');
});
test('all options are distinct and answers appear in original excerpt',()=>{
  for(const q of buildStudyMaterials(sample).questions){
    assert.equal(new Set(q.options).size,4);
    assert(q.prompt.includes('＿＿＿'));
    assert(q.explanation.includes(q.options[q.correctIndex]));
  }
});
test('does not invent distractors from insufficient source material',()=>assert.equal(buildStudyMaterials(sample.slice(0,2)).questions.length,0));
test('filters by selected video',()=>assert.equal(buildStudyMaterials([...sample,{...sample[0],id:'5',videoId:'other'}],'other').summary.length,1));
test('deduplicates source segments',()=>assert.equal(buildStudyMaterials([...sample,...sample]).totalSegments,4));
test('handles missing material',()=>assert.deepEqual(buildStudyMaterials([], ''),{summary:[],questions:[],totalSegments:0,summaryLimited:false}));
test('respects bounded question count',()=>assert.equal(buildStudyMaterials(sample,'v',2).questions.length,2));
