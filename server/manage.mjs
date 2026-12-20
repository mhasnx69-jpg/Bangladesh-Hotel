 
import {randomBytes,scrypt} from 'node:crypto';import {promisify} from 'node:util';import {inviteOwner,verifySensitive} from './auth.mjs';
const json=body=>body;const fail=(m,s)=>{throw Object.assign(new Error(m),{status:s})};
const bad=m=>fail(m,400);
const deny=()=>fail('You do not have permission for this action.',403);
const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max?v.trim():null;
const list=v=>Array.isArray(v)&&v.length<=30&&v.every(x=>typeof x==='string'&&x.trim()&&x.trim().length<=80)?v.map(x=>x.trim()):null;
const emailOk=v=>typeof v==='string'&&v.length<=160&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export async function manageAction(tx,action,data,user){const query=tx.q,one=tx.one;
 const role=user?.role;
 const canManage=['owner','manager','admin'].includes(role);
 if(action==='roomExtras'){
  if(!canManage)return deny();
  const id=str(data?.id,80),amenities=list(data?.amenities),amenitiesBn=list(data?.amenitiesBn??[]);
  const photo=data?.photo===undefined?undefined:str(data.photo,600);
  if(!id||!amenities||!amenitiesBn||photo===null)return bad('Check the room amenities and photo.');
  const patch={amenities,amenitiesBn,...(photo?{photo}:{})};
  const rows=await query("update hotel.rooms set data=data||$2::jsonb where id=$1 returning id",[id,JSON.stringify(patch)]);
  return rows.length?json({ok:true}):bad('Room type not found.');
 }
 if(action==='roomDelete'){
  if(!canManage)return deny();
  const id=str(data?.id,80); if(!id)return bad('Choose a room type.');
  const used=await one("select (select count(*) from hotel.bookings where room=$1)+(select count(*) from hotel.physical_rooms where room=$1) as n",[id]);
  if(Number(used?.n)>0)return bad('This room type still has bookings or physical rooms. Move or delete those first.');
  const rows=await query('delete from hotel.rooms where id=$1 returning id',[id]);
  return rows.length?json({ok:true}):bad('Room type not found.');
 }
 if(action==='physicalSave'){
  if(!canManage)return deny();
  const label=str(data?.label,20),room=str(data?.room,80),state=str(data?.state,20);
  const floor=Number(data?.floor);
  if(!label||!room||!['ready','cleaning','maintenance','occupied','blocked'].includes(state)||!Number.isInteger(floor)||floor<0||floor>60)return bad('Check room number, type, floor and status.');
  const exists=await one('select id from hotel.rooms where id=$1',[room]); if(!exists)return bad('Room type not found.');
  await query('alter table hotel.physical_rooms add column if not exists floor integer not null default 0');
  if(data?.id){
   const id=str(data.id,80); if(!id)return bad('Choose a physical room.');
   const rows=await query('update hotel.physical_rooms set label=$2,room=$3,state=$4,floor=$5,version=version+1 where id=$1 returning id',[id,label,room,state,floor]);
   return rows.length?json({ok:true,id}):bad('Physical room not found.');
  }
  const id='unit-'+Date.now().toString(36);
  await query('insert into hotel.physical_rooms(id,label,room,state,floor) values($1,$2,$3,$4,$5)',[id,label,room,state,floor]);
  return json({ok:true,id});
 }
 if(action==='physicalDelete'){
  if(!canManage)return deny();
  const id=str(data?.id,80); if(!id)return bad('Choose a physical room.');
  const rows=await query('delete from hotel.physical_rooms where id=$1 returning id',[id]);
  return rows.length?json({ok:true}):bad('Physical room not found.');
 }
 if(action==='physicalList'){
  if(!canManage)return deny();
  await query('alter table hotel.physical_rooms add column if not exists floor integer not null default 0');
  return json({units:await query('select id,label,room,state,floor from hotel.physical_rooms order by floor,label')});
 }
 if(action==='contentDelete'){
  if(!canManage)return deny();
  const slug=str(data?.slug,120); if(!slug)return bad('Choose a content page.');
  const rows=await query("delete from hotel.content where id=$1 or data->>'slug'=$1 returning id",[slug]);
  return rows.length?json({ok:true}):bad('Content page not found.');
   
   
   
   
  return json({ok:true});
 }
 if(action==='staffList'){
  if(!['owner','manager'].includes(role))return deny();
  return json({staff:await query('select id,email,role,active,(factor is not null) as factor_set from hotel.staff order by role,email')});
 }
 if(action==='factorReset'){await verifySensitive(tx,user,data);
  if(role!=='owner')return deny();
  const email=str(data?.email,160)?.toLowerCase(); if(!emailOk(email))return bad('Enter a valid staff email.');
  const rows=await query('update hotel.staff set factor=null where lower(email)=$1 returning email',[email]);
  return rows.length?json({ok:true}):bad('Staff account not found.');
 }
 if(action==='ownerInvite'){return json(await inviteOwner(tx,user,data))}if(action==='ownerInviteStatus'){if(role!=='owner')return deny();return json({pending:await one("select email,invite_expiry from hotel.staff where role='owner' and hash is null and invite_hash is not null order by invite_expiry desc limit 1")})}if(action==='ownerInviteCancel'){if(role!=='owner')return deny();await verifySensitive(tx,user,data);const rows=await query("delete from hotel.staff where role='owner' and hash is null and invite_hash is not null returning email");return json({ok:true,cancelled:rows.length})}if(action==='ownerHandover'){return bad('Use owner invite handover. The buyer sets their own password.');
  if(role!=='owner')return deny();
  const email=str(data?.email,160)?.toLowerCase(),name=str(data?.name,120),password=typeof data?.password==='string'?data.password:'';
  if(!emailOk(email)||!name||password.length<12||password.length>200)return bad('Enter the new owner name, valid email and a password of at least 12 characters.');
  if(email===String(user.email||'').toLowerCase())return bad('The new owner must be a different account.');
  const salt=randomBytes(16).toString('hex');const passwordHash=salt+'.'+(await promisify(scrypt)(password,salt,64)).toString('hex');
  await query("insert into hotel.staff(id,email,role,active,hash,factor) values($1,$2,'owner',true,$3,null) on conflict(email) do update set role='owner',active=true,hash=excluded.hash,factor=null",['staff-'+Date.now().toString(36),email,passwordHash]);
  await query("update hotel.staff set role='admin' where lower(email)=$1",[String(user.email||'').toLowerCase()]);
  return json({ok:true});
 }
 if(action==='backupExport'){
  if(role!=='owner')return deny();
  const tables={};
  for(const t of ['rooms','physical_rooms','bookings','settings','offers','reviews']){
   try{tables[t]=await query('select * from hotel.'+t+' limit 5000');}catch{tables[t]=[];}
  }
  tables.staff=await query('select id,email,role,active from hotel.staff');
  return json({exportedAt:new Date().toISOString(),tables});
 }
 return null;
}
