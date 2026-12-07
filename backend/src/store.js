export const users = [
 {id:'u1',name:'示範學生',email:'student@studyflow.demo',role:'student'},
 {id:'u2',name:'示範教師',email:'teacher@studyflow.demo',role:'teacher'},
 {id:'u3',name:'系統管理員',email:'admin@studyflow.demo',role:'admin'}
];
export const courses = [
 {id:'c1',title:'資料庫系統概論',description:'認識資料庫、資料表、主鍵與 SQL 查詢。',teacherId:'u2',status:'published'},
 {id:'c2',title:'計算機網路入門',description:'理解網路設備、MAC 位址與交換器運作。',teacherId:'u2',status:'published'}
];
export const segments = [
 {id:'s1',courseId:'c1',title:'資料庫與資料表',startSec:42,text:'資料庫是有組織地儲存與管理資料的集合。資料表由欄位與資料列組成。',keywords:['資料庫','資料表','欄位','資料列']},
 {id:'s2',courseId:'c1',title:'主鍵與外鍵',startSec:138,text:'主鍵用來唯一識別資料表中的每一筆資料；外鍵用來建立資料表之間的關聯。',keywords:['主鍵','外鍵','關聯']},
 {id:'s3',courseId:'c1',title:'SQL 查詢',startSec:255,text:'SELECT 用來選取資料，WHERE 用來設定篩選條件，ORDER BY 可指定排序方式。',keywords:['SQL','SELECT','WHERE','查詢']},
 {id:'s4',courseId:'c2',title:'MAC 位址',startSec:65,text:'MAC 位址是網路介面卡的實體位址，通常以十六進位表示。',keywords:['MAC','位址','網卡']},
 {id:'s5',courseId:'c2',title:'交換器學習',startSec:172,text:'交換器會根據收到訊框的來源 MAC 位址學習並更新 MAC Table，再依目的 MAC 位址決定轉送埠。',keywords:['交換器','MAC Table','轉送','學習']}
];
export const questions = [];
