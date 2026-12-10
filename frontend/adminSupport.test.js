import assert from 'node:assert/strict';
import {test} from 'node:test';
import {supportFields,announcementFields,replyFields,roleFields,adminRpc} from './src/adminSupport.js';
test('report fields are trimmed',()=>assert.deepEqual(supportFields(' 標題 ',' 內容 '),{p_title:'標題',p_description:'內容'}));
test('empty or oversized report rejected',()=>{
 assert.throws(()=>supportFields('','x'));assert.throws(()=>supportFields('x','a'.repeat(2001)));
});
test('announcement audience is restricted',()=>{
 assert.equal(announcementFields('公告','內容','teacher').p_audience,'teacher');
 assert.throws(()=>announcementFields('公告','內容','guest'));
});
test('reply requires valid status and content',()=>{
 assert.equal(replyFields('r','resolved','完成').p_status,'resolved');
 assert.throws(()=>replyFields('r','resolved',' '));assert.throws(()=>replyFields('r','unknown','x'));
});
test('student and teacher transition parameters',()=>{
 assert.deepEqual(roleFields('admin',{id:'user',role:'student'},'teacher'),{p_target:'user',p_role:'teacher'});
 assert.equal(roleFields('admin',{id:'user',role:'teacher'},'student').p_role,'student');
});
test('cannot change self, admin or create admin via role helper',()=>{
 assert.throws(()=>roleFields('admin',{id:'admin',role:'admin'},'student'));
 assert.throws(()=>roleFields('admin',{id:'user',role:'student'},'admin'));
 assert.throws(()=>roleFields('admin',{id:'other',role:'admin'},'student'));
});
test('RPC zero and false preserved without fabricating success',async()=>{
 assert.equal(await adminRpc({rpc:async()=>({data:0})},'x'),0);
 assert.equal(await adminRpc({rpc:async()=>({data:false})},'x'),false);
});
test('RPC scope and validation error mapping',async()=>{
 await assert.rejects(adminRpc({rpc:async()=>({error:{code:'42501'}})},'x'),/權限/);
 await assert.rejects(adminRpc({rpc:async()=>({error:{code:'22023'}})},'x'),/規格/);
});
