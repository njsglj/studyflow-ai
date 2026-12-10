-- Suppress duplicate notices and audit events from identical support replies.
create or replace function public.studyflow_support_reply(p_id uuid,p_status text,p_reply text)
returns boolean language plpgsql security definer set search_path='' as $$
declare recipient uuid; prior_status text; prior_reply text;
begin
 perform public.studyflow_require_admin();
 if p_status is null or p_status not in ('open','processing','resolved') or p_reply is null
   or char_length(btrim(p_reply)) not between 1 and 2000 then
  raise exception 'Invalid reply' using errcode='22023';
 end if;
 -- Serialize replies to the same case. Identical retries are successful no-ops.
 select c.user_id,c.status,c.admin_reply into recipient,prior_status,prior_reply
 from public.studyflow_support_cases c where c.id=p_id for update;
 if not found then return false; end if;
 if prior_status is not distinct from p_status and prior_reply is not distinct from btrim(p_reply) then
  return true;
 end if;
 update public.studyflow_support_cases c set status=p_status,admin_reply=btrim(p_reply),updated_at=now()
 where c.id=p_id;
 insert into public.studyflow_support_events(case_id,reviewer_id,status,reply) values(p_id,auth.uid(),p_status,btrim(p_reply));
 insert into public.studyflow_notices(user_id,kind,title,message)
 values(recipient,'support','問題回報已更新','管理員已更新處理狀態及回覆，請前往問題回報查看。');
 return true;
end;
$$;
