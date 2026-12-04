// SMILES adapter: retains platform-access authentication and the existing APOLLON memory.
const base = Deno.env.get('SUPABASE_URL') || '';
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const origins = new Set(['https://triznes.online','https://www.triznes.online','https://smiles-full-visual-v6-daniel.dmittiyglazunovvv.chatgpt.site','capacitor://localhost','http://localhost','http://127.0.0.1:4173']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function db(path:string,body?:unknown,method='POST',prefer='return=representation') {
 const r=await fetch(`${base}/rest/v1/${path}`,{method:body===undefined?'GET':method,headers:{apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json',Prefer:prefer},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw new Error(`database_${r.status}`);
 const text=await r.text(); return text?JSON.parse(text):null;
}
async function service(name:string,body:unknown) {
 const r=await fetch(`${base}/functions/v1/${name}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(40000)});
 return {status:r.status,data:await r.json()};
}
export async function handler(req:Request) {
 const origin=req.headers.get('origin')||'';
 const headers:Record<string,string>={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
 if(origins.has(origin))headers['Access-Control-Allow-Origin']=origin;
 const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
 if(origin&&!origins.has(origin))return json({ok:false,error:'origin_not_allowed'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method==='GET')return json({ok:true,service:'TRIZNES SMILES',version:'1.0.0',auth:'existing_platform_sessions',voice:'not_connected',avatar_generation:'not_connected'});
 if(req.method!=='POST')return json({ok:false,error:'method_not_allowed'},405);
 if(Number(req.headers.get('content-length')||0)>24000)return json({ok:false,error:'request_too_large'},413);
 try {
  const raw=await req.text(); if(raw.length>24000)return json({ok:false,error:'request_too_large'},413);
  let b;try{b=JSON.parse(raw)}catch{return json({ok:false,error:'invalid_json'},400)}
  const action=String(b?.action||'');
  if(action==='world')return json({ok:true,world:await db('rpc/triznes_app_world',{})});
  if(action==='feed'){const r=await service('triznes-provider-probe',{action:'feed'});return json(r.data,r.status)}
  if(action==='login'){
   // Existing name-based + IP/name rate limits remain authoritative; no credential logging.
   const r=await service('triznes-platform-access',{action:'login',name:String(b.name||'').slice(0,120),pin:String(b.pin||'').slice(0,10)});return json(r.data,r.status);
  }
  if(action==='email_login'){
   const r=await service('neurofarm-user-invite',{action:'email_login',email:String(b.email||'').slice(0,254),password:String(b.password||'').slice(0,300),mfa_code:String(b.mfa_code||'').slice(0,6)});return json(r.data,r.status);
  }
  if(action==='events')return json({ok:true,events:await db(`triznes_events?status=eq.scheduled&starts_at=gte.${encodeURIComponent(new Date().toISOString())}&select=id,title,starts_at,venue_name,address,description&order=starts_at&limit=50`)});
  if(action==='slots'){
   let range='';
   if(b.day){
    const day=String(b.day);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day+'T00:00:00+03:00')))return json({ok:false,error:'invalid_day'},400);
    const start=new Date(day+'T00:00:00+03:00'),end=new Date(start.getTime()+86400000);
    if(new Date(start.getTime()+10800000).toISOString().slice(0,10)!==day)return json({ok:false,error:'invalid_day'},400);
    range=`&and=(starts_at.gte.${encodeURIComponent(start.toISOString())},starts_at.lt.${encodeURIComponent(end.toISOString())})`;
   }
   const slots=await db(`smiles_studio_slots?enabled=eq.true&starts_at=gt.${encodeURIComponent(new Date().toISOString())}&select=id,studio,starts_at,ends_at&order=starts_at&limit=100${range}`);
   // Only occupancy is returned, never other participants' IDs or purposes.
   const ids=slots.map((s:any)=>s.id);
   const booked=ids.length?await db(`smiles_studio_bookings?status=eq.confirmed&slot_id=in.(${ids.join(',')})&select=slot_id`):[];
   return json({ok:true,slots:slots.filter((s:any)=>!booked.some((x:any)=>x.slot_id===s.id))});
  }
  const token=String(b?.session_token||'');
  if(token.length<24||token.length>400)return json({ok:false,error:'session_invalid'},401);
  const auth=await service('triznes-platform-access',{action:'status',session_token:token});
  if(!auth.data?.ok||!auth.data?.player?.id)return json({ok:false,error:auth.data?.error||'session_invalid'},auth.status>=400?auth.status:401);
  const player=auth.data.player.id;
  if(action==='me') {
   const [me,trial,bookings]=await Promise.all([db('rpc/triznes_app_me',{p_session_token:token}),db(`smiles_trial_access?player_id=eq.${player}&select=started_at,expires_at`),db(`smiles_studio_bookings?player_id=eq.${player}&select=id,purpose,status,smiles_studio_slots(starts_at,ends_at,studio)&order=created_at.desc&limit=30`)]);
   if(!me?.ok)return json({ok:false,error:me?.error||'profile_unavailable'},503);
   return json({ok:true,me,trial:trial[0]||null,bookings});
  }
  if(action==='guide'||action==='apollon'){
   const trials=await db(`smiles_trial_access?player_id=eq.${player}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=player_id&limit=1`);
   const card=auth.data.card;
   const activeCard=card?.status==='active'&&(!card.expires_at||Date.parse(card.expires_at)>Date.now());
   if(!trials.length&&!activeCard)return json({ok:false,error:'trial_or_card_required'},403);
   const message=String(b.message||'').trim();if(!message||message.length>4000)return json({ok:false,error:'invalid_message'},400);
   const history=Array.isArray(b.history)?b.history.slice(-10).map((h:any)=>({role:h.role==='user'?'user':'assistant',text:String(h.text||'').slice(0,700)})):[];
   const r=await service('triznes-provider-probe',{action,session_token:token,message,history});return json(r.data,r.status);
  }
  if(action==='dream_save'){
   const intention=String(b.intention||'').trim();
   if(!intention||intention.length>3000)return json({ok:false,error:'invalid_intention'},400);
   await db(`platform_players?id=eq.${player}`,{intention,updated_at:new Date().toISOString()},'PATCH','return=minimal');
   return json({ok:true});
  }
  if(action==='trial_start'){
   // ON CONFLICT never renews or extends an existing seven-day trial.
   await db('smiles_trial_access?on_conflict=player_id',{player_id:player},'POST','resolution=ignore-duplicates,return=minimal');
   return json({ok:true,trial:(await db(`smiles_trial_access?player_id=eq.${player}&select=started_at,expires_at`))[0]});
  }
  if(action==='book'){
   if(!uuid.test(String(b.slot_id)))return json({ok:false,error:'invalid_slot'},400);
   const r=await db('rpc/smiles_book_studio',{p_player_id:player,p_slot_id:b.slot_id,p_purpose:String(b.purpose||'')});return json(r,r.ok?200:r.error==='black_card_required'?403:409);
  }
  if(action==='cancel_booking'){
   if(!uuid.test(String(b.booking_id)))return json({ok:false,error:'invalid_booking'},400);
   const rows=await db(`smiles_studio_bookings?id=eq.${b.booking_id}&player_id=eq.${player}&status=eq.confirmed`,{status:'cancelled',cancelled_at:new Date().toISOString()},'PATCH');
   return json({ok:rows.length>0,...(rows.length?{}:{error:'booking_not_found'})},rows.length?200:404);
  }
  if(action==='logout'){const r=await service('triznes-platform-access',{action:'logout',session_token:token});return json(r.data,r.status)}
  return json({ok:false,error:'unknown_action'},400);
 }catch{return json({ok:false,error:'service_unavailable'},503)}
}
