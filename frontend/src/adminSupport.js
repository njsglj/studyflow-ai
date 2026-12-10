function validateText(title,body){
 const t=typeof title==='string'?title.trim():'';
 const b=typeof body==='string'?body.trim():'';
 if(!t||t.length>120||!b||b.length>2000)throw Error('標題限 1–120 字，內容限 1–2000 字。');
 return {title:t,body:b};
}
export function supportFields(title,description){
 const v=validateText(title,description);
 return {p_title:v.title,p_description:v.body};
}

export function announcementFields(title,message,audience){
 const v=validateText(title,message);
 if(!['all','student','teacher','admin'].includes(audience))throw Error('請選擇有效通知對象。');
 return {p_title:v.title,p_message:v.body,p_audience:audience};
}

export function replyFields(id,status,reply){
 const value=typeof reply==='string'?reply.trim():'';
 if(!id||!['open','processing','resolved'].includes(status)||!value||value.length>2000)throw Error('請確認案件、狀態與回覆內容。');
 return {p_id:id,p_status:status,p_reply:value};
}

export function roleFields(actor,target,next){
 if(!actor||!target?.id||actor===target.id||!['student','teacher'].includes(target.role)||!['student','teacher'].includes(next)||target.role===next)throw Error('不允許此角色變更。');
 return {p_target:target.id,p_role:next};
}

export async function adminRpc(client,name,params={}){
 const {data,error}=await client.rpc(name,params);
 if(error?.code==='42501')throw Error('沒有執行此操作的權限。');
 if(error?.code==='22023')throw Error('資料不符規格、達到操作上限，或教師仍有授課課程。');
 if(error)throw Error('系統操作失敗，請確認資料庫設定與網路。');
 return data;
}
