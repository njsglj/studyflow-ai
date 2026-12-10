import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSubtitleFile } from './src/subtitleImport.js';
test('SRT times group adjacent cues and separate gaps',()=>{
  const data=parseSubtitleFile('1\r\n00:00:01,100 --> 00:00:03,200\r\n資料庫概論\r\n\r\n2\r\n00:00:04,000 --> 00:00:06,000\r\n主鍵用於識別資料。\r\n\r\n3\r\n00:00:55,000 --> 00:00:57,000\r\n外鍵建立關聯。');
  assert.equal(data.length,2);assert.equal(data[0].start_seconds,1);assert.equal(data[0].end_seconds,6);
});
test('VTT removes markup and identical overlapping cues',()=>{
  const data=parseSubtitleFile('WEBVTT\n\n00:01.000 --> 00:04.000 align:start\n<b>資料庫</b>\n\nNOTE sample\nignore me\n\n00:03.500 --> 00:06.000\n資料庫');
  assert.equal(data.length,1);assert.equal(data[0].content,'資料庫');assert.equal(data[0].end_seconds,6);
});
test('decodes known entities',()=>assert.equal(parseSubtitleFile('WEBVTT\n\n00:00.000 --> 00:01.100\n&amp; test')[0].content,'& test'));
test('invalid, empty and oversized cues are rejected',()=>{
  for(const value of ['','hello','1\n00:00:09,000 --> 00:00:03,000\nbad','1\n00:00:01,000 --> 00:00:03,000\n'+'a'.repeat(1201)])assert.throws(()=>parseSubtitleFile(value));
});
