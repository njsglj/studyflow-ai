export function createLineAssistant({db,hash,newCode,answerFromTranscripts,siteUrl,allowedCourses=[]}) {
  const approved=new Set(allowedCourses);
  const rpc=async(name,params)=>{const {data,error}=await db.rpc(name,params);if(error)throw Error('LINE database operation failed');return data};
  const help='StudyFlow AI 智慧助教\n綁定：取得一次性驗證碼\n課程：查看已修讀課程\n問 1 問題：詢問清單第 1 門課程\n通知：查看未讀通知數量\n解除綁定：移除帳號連結\n網站：'+siteUrl;
  const limit=text=>{let out='';for(const c of String(text)){if(out.length+c.length>4400)return out+'…';out+=c}return out};
  return async function handle(event){
    if(event?.source?.type!=='user'||!/^U[0-9a-fA-F]{32}$/.test(event.source.userId||''))return null;
    const id=event.source.userId;
    if(event.type==='unfollow'){await rpc('studyflow_line_forget',{p_line_id:id});return null}
    if(event.type!=='message'||event.message?.type!=='text'||typeof event.message.text!=='string'||!event.replyToken)return null;
    const text=event.message.text.trim();
    if(text==='綁定'){
      const code=newCode();
      const ok=await rpc('studyflow_line_issue',{p_line_id:id,p_hash:hash(code)});
      return ok===true?'請登入你自己的 StudyFlow 學生帳號，在 LINE 綁定頁輸入以下驗證碼（5 分鐘有效）：\n'+code+'\n請勿轉傳或使用別人提供的驗證碼。\n'+siteUrl:'此 LINE 已綁定或已有有效驗證碼。請等待五分鐘或先解除綁定。';
    }
    if(text==='解除綁定'){await rpc('studyflow_line_forget',{p_line_id:id});return '已解除此 LINE 的帳號連結。'}
    if(['說明','help','網站'].includes(text.toLowerCase()))return help;
    if(await rpc('studyflow_line_is_linked',{p_line_id:id})!==true)return '請先傳送「綁定」，並在自己的 StudyFlow 學生帳號完成驗證。';
    if(text==='通知'){
      const n=await rpc('studyflow_line_notice_summary',{p_line_id:id});
      return Number.isSafeInteger(n)&&n>=0?'你有 '+n+' 則未讀站內通知。\n登入網站查看：'+siteUrl:'目前無法取得通知數量。';
    }
    if(text==='課程'||/^問\s/.test(text)){
      const available=await rpc('studyflow_line_courses',{p_line_id:id});
      const courses=Array.isArray(available)?available.filter(c=>approved.has(c.id)):available;
      if(!Array.isArray(courses)||courses.length>20)throw Error('invalid courses');
      const list=()=>limit(courses.length?'已開放 LINE 問答的修課清單（最多 20 門）：\n'+courses.map((c,i)=>(i+1)+'. '+String(c.title).slice(0,120)).join('\n')+'\n輸入：問 1 你的問題\n課程順序可能更新，提問前請確認。':'目前沒有開放 LINE 問答的已發布修課課程。');
      if(text==='課程')return list();
      const match=/^問\s+(\d{1,2})\s+([\s\S]+)$/.exec(text);
      if(!match||!match[2].trim()||match[2].trim().length>1000||!courses[Number(match[1])-1])return list();
      const course=courses[Number(match[1])-1];
      const rows=await rpc('studyflow_line_transcripts',{p_line_id:id,p_course_id:course.id});
      if(!Array.isArray(rows)||rows.length>500)throw Error('invalid transcripts');
      const result=answerFromTranscripts(rows.map(r=>({id:r.id,videoId:r.video_id,title:r.title,text:r.content,keywords:r.keywords,startSec:r.start_seconds})),match[2].trim());
      const refs=(result.citations||[]).slice(0,4).map(c=>c.title+' · '+Math.floor(c.startSec/60)+':'+String(c.startSec%60).padStart(2,'0')).join('\n');
      return limit('【'+course.title+'】\n'+String(result.answer).slice(0,3300)+(refs?'\n\n教材時間戳記：\n'+refs:'')+'\n\n登入網站觀看原課程：'+siteUrl);
    }
    return help;
  };
}
