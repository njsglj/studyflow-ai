import {createHmac,timingSafeEqual,createHash,randomBytes} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {createLineAssistant} from './lineAssistant.js';
import {answerFromTranscripts} from './courseAnswer.js';

export function verifyLineSignature(raw,signature,secret){
 if(!Buffer.isBuffer(raw)||typeof signature!=='string'||typeof secret!=='string'||!secret||
    !/^[A-Za-z0-9+/]{43}=$/.test(signature))return false;
 const expected=createHmac('sha256',secret).update(raw).digest();
 const supplied=Buffer.from(signature,'base64');
 return supplied.length===expected.length&&timingSafeEqual(supplied,expected);
}
export function createLineWebhook({env=process.env,fetcher=globalThis.fetch,now=Date.now,db:providedDb}={}){
 if(env.STUDYFLOW_LINE_ENABLED!=='true')return null;
 const {LINE_CHANNEL_SECRET:secret,LINE_CHANNEL_ACCESS_TOKEN:token,LINE_BOT_USER_ID:destination,
   SUPABASE_URL:dbUrl,SUPABASE_SERVICE_ROLE_KEY:dbKey,STUDYFLOW_SITE_URL:site}=env;
 let siteUrl;
 try{const u=new URL(site);if(u.protocol!=='https:'||u.username||u.password)throw Error();siteUrl=u.href}catch{return null}
 if(!secret||!token||!/^U[0-9a-fA-F]{32}$/.test(destination||'')||(!providedDb&&(!dbUrl||!dbKey)))return null;
 const db=providedDb||createClient(dbUrl,dbKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const allowedCourses=String(env.STUDYFLOW_LINE_COURSES||'').split(',').map(s=>s.trim()).filter(Boolean);
 const handle=createLineAssistant({db,siteUrl,answerFromTranscripts,allowedCourses,
   hash:code=>createHash('sha256').update(code).digest('hex'),
   newCode:()=>randomBytes(16).toString('hex')});
 return async function webhook(req,res){
  res.set('Cache-Control','no-store');
  if(!verifyLineSignature(req.body,req.get('x-line-signature'),secret))return res.sendStatus(401);
  let payload;
  try{payload=JSON.parse(req.body.toString('utf8'))}catch{return res.sendStatus(400)}
  if(payload?.destination!==destination||!Array.isArray(payload.events)||payload.events.length>50)return res.sendStatus(400);
  // LINE's webhook verification sends an empty events array.
  for(const event of payload.events){
   if(!event||typeof event.webhookEventId!=='string'||event.webhookEventId.length>100||
      !Number.isFinite(event.timestamp)||Math.abs(now()-event.timestamp)>300000)continue;
   if(event.source?.type!=='user'||!/^U[0-9a-fA-F]{32}$/.test(event.source.userId||''))continue;
   if(event.type!=='unfollow'&&(event.type!=='message'||event.message?.type!=='text'||!event.replyToken))continue;
   try{
    const claim=await db.rpc('studyflow_line_event',{p_event_id:event.webhookEventId});
    if(claim.error)throw Error('event claim failed');
    if(claim.data!==true)continue;
    const text=await handle(event);
    if(!text)continue;
    const response=await fetcher('https://api.line.me/v2/bot/message/reply',{
     method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
     body:JSON.stringify({replyToken:event.replyToken,messages:[{type:'text',text}]}),
     signal:AbortSignal.timeout(8000)
    });
    if(!response.ok)throw Error('reply failed');
   }catch{
    // Do not log message content, link codes, tokens or LINE user IDs.
    console.error('LINE webhook event processing failed');
   }
  }
  return res.sendStatus(200);
 };
}
