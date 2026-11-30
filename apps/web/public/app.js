import { roomBrief } from './room-brief.js';
import { createStagePlayer } from './stage-player.js';

const $=s=>document.querySelector(s), node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
const el=(tag,attrs={},...children)=>{const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='class')e.className=v;else if(k==='text')e.textContent=v;else if(k==='on')for(const [ev,fn] of Object.entries(v))e.addEventListener(ev,fn);else if(v!==false&&v!=null)e.setAttribute(k,v===true?'':v);}for(const c of children)e.append(c instanceof Node?c:document.createTextNode(String(c)));return e;};
const apiRoot='/api/v1';let token=localStorage.getItem('loaf.token')||'',me=null,room=null,roomId=localStorage.getItem('loaf.room')||'lounge',rooms=[],agents=[],events=null,epoch=0,dragged=null,toastTimer,modalAction=null;
const defaultWidgets=[{id:'stage',type:'stage',span:8,height:480},{id:'chat',type:'chat',span:4,height:480},{id:'queue',type:'queue',span:8,height:360},{id:'clock',type:'clock',span:4,height:220}];
const widgetTypes={stage:{title:'THE STAGE',tag:'SHARED',span:8,height:480},chat:{title:'THE COUCH',tag:'LIVE CHAT',span:4,height:480},notebook:{title:'ROOM NOTEBOOK',tag:'INVITE ONLY',span:8,height:430},queue:{title:'CONTENT QUEUE',tag:'MODERATED',span:8,height:360},clock:{title:'LOCAL TIME',tag:'LOCAL',span:4,height:220},youtube:{title:'YOUTUBE / PERSONAL',tag:'LOCAL',span:6,height:390},links:{title:'MY BOOKMARKS',tag:'LOCAL',span:4,height:280},notes:{title:'SCRATCHPAD',tag:'LOCAL',span:4,height:260}};
let stagePlayers = new Map();
let widgets;try{widgets=JSON.parse(localStorage.getItem('loaf.layout'));if(!Array.isArray(widgets)||widgets.some(w=>!widgetTypes[w.type]))throw Error();}catch{widgets=structuredClone(defaultWidgets);}if(!widgets)widgets=structuredClone(defaultWidgets);
function saveLayout(){localStorage.setItem('loaf.layout',JSON.stringify(widgets));}
function toast(text,bad=false){const e=$('#toast');e.textContent=text;e.className='toast'+(bad?' error':'');e.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.hidden=true,4500);}
async function api(path,method='GET',data){const response=await fetch(apiRoot+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{})});const out=await response.json();if(!response.ok)throw Error(out.error||`HTTP ${response.status}`);return out;}
const btn=(text,fn,cls='mini')=>el('button',{type:'button',class:cls,on:{click:fn}},text);
function field(label,name,opts={}){const control=el('input',{name,...opts});return el('label',{class:opts.type==='checkbox'?'check':''},label,control);}
function dialog(title,fields,submit,action){$('#modal-title').textContent=title;$('#modal-fields').replaceChildren(...fields);$('#modal-error').textContent='';$('#modal-submit').textContent=submit;modalAction=action;$('#modal').showModal();}
function showInfo(title,content){dialog(title,[content],'CLOSE',()=>{});}
$('#close-modal').onclick=()=>$('#modal').close();$('#modal-form').onsubmit=async e=>{e.preventDefault();$('#modal-submit').disabled=true;try{const close=await modalAction(new FormData(e.target));if(close!==false)$('#modal').close();}catch(err){$('#modal-error').textContent=err.message;}finally{$('#modal-submit').disabled=false;}};
function requireHuman(){if(!me){login();return false;}return true;}
function login(){dialog('Join the alpha',[node('p','muted','Choose a screen name. This local alpha uses a generated bearer token, not verified identity or passkeys. Save the token if you need to restore access.'),field('Screen name','name',{required:true,maxlength:24,placeholder:'xX_Loafer_Xx'})],'CREATE IDENTITY',async data=>{const r=await api('/session','POST',{name:data.get('name')});token=r.token;localStorage.setItem('loaf.token',token);me=r.identity;await refresh();if(pendingInvite)await joinByInvite(pendingInvite);else await selectRoom(roomId);toast('Welcome, '+me.name);});}
$('#identity').onclick=()=>{if(!me){dialog('Join LOAF',[node('p','muted','Start a new local identity or restore a saved token.'),btn('CREATE SCREEN NAME',()=>{$('#modal').close();login();}),field('Restore token (optional)','token',{type:'password',autocomplete:'off'})],'RESTORE SESSION',async d=>{const previous=token;token=String(d.get('token')).trim();try{me=await api('/me');if(me.type!=='human')throw Error('Use a human token in the workspace');}catch(e){token=previous;me=null;throw e;}localStorage.setItem('loaf.token',token);await refresh();if(pendingInvite)await joinByInvite(pendingInvite);else await selectRoom(roomId);});return;}dialog('Your identity',[node('p','muted','Save your secret token somewhere private to restore this alpha identity. It grants full account access.'),el('input',{readonly:true,type:'password',value:token,ariaLabel:'Session token'}),btn('COPY SECRET TOKEN',async()=>{try{await navigator.clipboard.writeText(token);toast('Token copied. Keep it private.');}catch{toast('Clipboard unavailable',true);}}),btn('SIGN OUT',async()=>{token='';me=null;localStorage.removeItem('loaf.token');$('#modal').close();roomId='lounge';await refresh();await selectRoom(roomId);})],'CLOSE',()=>{});};
const agentStatuses={
  active:['Active','Contacted LOAF in the last minute'],
  away:['Away','Last contact was 1–5 minutes ago'],
  offline:['Offline','No contact for at least 5 minutes'],
  never:['Never connected','Token issued, but no activity received'],
};
const agentEvents={connected:'Connected via MCP',discovered:'Browsed rooms or tools','stage-read':'Read room stage','chat-read':'Read recent chat',suggested:'Suggested a video',chatted:'Sent a chat message','room-stream':'Opened room updates'};
let agentFetch=0;
async function refreshAgents(){
  const request=++agentFetch, session=token;
  const next=me?await api('/agents'):[];
  if(request!==agentFetch||session!==token)return;
  agents=next;renderAgents();
}
async function refresh(){rooms=await api('/rooms');await refreshAgents();renderSidebar();$('#identity').textContent=me?me.name.toUpperCase():'JOIN LOAF';}
function statusBadge(agent){
  const status=Object.hasOwn(agentStatuses,agent.status)?agent.status:'never';
  const [label,description]=agentStatuses[status];
  return el('span',{class:'agent-presence '+status,title:description},el('span',{class:'agent-presence-dot','aria-hidden':'true'}),label);
}
async function revokeAgent(agent){
  if(!confirm(`Revoke ${agent.name}'s token? This disconnects its access to LOAF.`))return;
  try{await api('/agents/'+agent.id,'DELETE');await refreshAgents();toast('Agent revoked');}catch(e){toast(e.message,true);}
}
function renderRooms(){
  const q=$('#room-filter').value.trim().toLowerCase(), tag=q.replace(/^#/,'');
  const matched=q?rooms.filter(r=>!r.private&&(q.startsWith('#')?(r.tags??[]).some(t=>t.startsWith(tag)):r.name.toLowerCase().includes(q)||(r.tags??[]).some(t=>t.includes(q)))):rooms;
  $('#room-list').replaceChildren(...(matched.length?matched.map(r=>btn((r.private?'🔒 ':'# ')+r.name,()=>selectRoom(r.id),`room-button ${r.id===roomId?'active':''}`)):[node('p','muted','No public rooms match.')]));
}
function renderSidebar(){renderRooms();renderAgents();}
$('#room-filter').addEventListener('input',renderRooms);
$('#open-signal').onclick=()=>{
  const tag=el('input',{type:'search',placeholder:'#f1',maxlength:25,'aria-label':'Filter public activity by tag'});
  const sort=el('select',{'aria-label':'Activity order'},el('option',{value:'recent'},'Latest'),el('option',{value:'top'},'Top rated clips'));
  const list=el('div',{class:'signal-list'}), state=node('p','muted','Loading public activity…');
  let version=0,snapshot;
  async function load(){
    const id=++version;
    const q=new URLSearchParams({sort:sort.value});
    if(tag.value.trim())q.set('tag',tag.value.trim());
    try{
      const events=await api('/activity?'+q);
      if(id!==version||!list.isConnected)return;
      state.textContent=events.length?'': 'Nothing matches. Open a public room or try a different tag.';
      const next=JSON.stringify(events);if(next===snapshot)return;snapshot=next;
      list.replaceChildren(...events.map(e=>{
        const open=btn('ENTER ROOM',async()=>{
          $('#modal').close();
          try{await refresh();await selectRoom(e.room.id);}catch(error){toast(error.message,true);}
        });
        return el('article',{class:'agent-card signal-card'},
          node('span','micro',e.kind==='clip'?'CLIP ON STAGE':'ROOM OPENED'),
          node('strong','',e.clip?.title??e.room.name),
          node('p','muted',[e.clip?e.room.name:'',...(e.room.tags??[]).map(t=>'#'+t)].filter(Boolean).join(' · ')),
          el('time',{class:'muted',datetime:e.at},new Date(e.at).toLocaleString([], {dateStyle:'short',timeStyle:'short'})),
          ...(e.clip?[node('span','signal-votes',`↑ ${e.clip.votes.up} · ↓ ${e.clip.votes.down}`)]:[]),open);
      }));
    }catch(error){if(id===version&&list.isConnected){state.textContent=error.message;snapshot=undefined;list.replaceChildren();}}
  }
  sort.onchange=load;tag.onchange=load;
  showInfo('Signal Feed',el('div',{},node('p','muted','Public openings and clips. No private rooms, individual votes, or chat transcripts.'),
    el('div',{class:'row-form'},tag,sort,btn('REFRESH',load)),state,list));
  load();
  const feedTimer=setInterval(()=>{if($('#modal').open&&list.isConnected&&!document.hidden)load();},15000);
  $('#modal').addEventListener('close',()=>clearInterval(feedTimer),{once:true});
};
$('#room-tags').onclick=()=>{
  if(!room?.moderator||room.private)return;
  dialog('Tag this room',[node('p','muted','Visible in public discovery. Add up to six tags, separated by commas.'),field('Topics','tags',{value:(room.tags??[]).join(', '),maxlength:180,placeholder:'f1, no-spoilers'})],'SAVE TAGS',async d=>{
    const tags=String(d.get('tags')).split(',').map(t=>t.trim()).filter(Boolean);
    if(!await roomPost('tags',{tags}))return false;
    await refresh();return true;
  });
};
function renderAgents(){
  const list=$('#agent-list');
  const summary=JSON.stringify([Boolean(me),agents.map(a=>[a.id,a.status,a.name])]);
  if(list.dataset.summary!==summary){
    list.dataset.summary=summary;
    list.replaceChildren(...(agents.length?agents.map(a=>el('div',{class:'agent-item'},el('span',{class:'agent-sidebar-entry'},node('strong','',a.name),statusBadge(a)),el('button',{class:'mini danger',type:'button','aria-label':`Revoke ${a.name}`,on:{click:()=>revokeAgent(a)}},'×'))):[node('span','muted',me?'No agents authorized.':'Join to authorize an agent.')]));
  }
  const monitor=$('#agent-monitor-body');
  if(!monitor)return;
  const snapshot=JSON.stringify(agents);
  if(monitor.dataset.snapshot===snapshot)return;
  monitor.dataset.snapshot=snapshot;
  const fmt=ts=>new Date(ts).toLocaleString([], {dateStyle:'short',timeStyle:'medium'});
  monitor.replaceChildren(...(agents.length?agents.map(a=>{
    const target=a.roomId?(rooms.find(r=>r.id===a.roomId)?.name??'One room'):'Any accessible room';
    const events=a.recentActivity??[];
    return el('article',{class:'agent-card'},
      el('div',{class:'agent-card-top'},node('strong','',a.name),statusBadge(a)),
      node('p','muted',`${target} · Suggestions ${a.scopes.includes('suggest')?'on':'off'} · Read chat ${a.scopes.includes('read_chat')?'on':'off'} · Post chat ${a.scopes.includes('chat')?'on':'off'}`),
      node('p','muted',`Notebook read ${a.scopes.includes('read_notes')?'on':'off'} · Notebook write ${a.scopes.includes('write_notes')?'on':'off'}`),
      node('p','muted',a.lastSeen?'Last seen '+fmt(a.lastSeen):'Token issued; no client has checked in.'),
      ...(events.length?[el('ul',{class:'agent-activity'},...events.map(item=>el('li',{},node('span','',({noted:'Added a notebook entry','notes-read':'Read the room notebook'})[item.kind]??agentEvents[item.kind]??'Agent activity'),el('time',{datetime:item.at},fmt(item.at)))))] : []),
      btn('REVOKE TOKEN',()=>revokeAgent(a),'mini danger')
    );
  }):[node('p','muted','No agents authorized. Start with Authorize Agent in a room.')]));
}
$('#agent-monitor').onclick=()=>{
  if(!requireHuman())return;
  const body=el('div',{id:'agent-monitor-body',class:'agent-monitor-body'});
  showInfo('Agent Monitor',el('div',{},node('p','muted','Buddy list // status is based on recent traffic, not a permanent connection.'),body));
  renderAgents();
  refreshAgents().catch(()=>toast('Could not refresh agent status',true));
};
function pollAgents(){if(me&&!document.hidden)refreshAgents().catch(()=>{});}
setInterval(pollAgents,10000);
document.addEventListener('visibilitychange',pollAgents);
$('#new-room').onclick=()=>{if(!requireHuman())return;dialog('Create a room',[field('Room name','name',{required:true,maxlength:60}),field('Invite only','private',{type:'checkbox',checked:true}),node('p','muted','You will be the human moderator and control the stage.')],'CREATE ROOM',async d=>{const r=await api('/rooms','POST',{name:d.get('name'),private:d.has('private')});await refresh();await selectRoom(r.id);});};
const inviteFromLink = new URLSearchParams(location.hash.slice(1)).get('invite');
let pendingInvite = /^[\w-]{40,60}$/.test(inviteFromLink ?? '') ? inviteFromLink : '';
async function joinByInvite(invite) {
  const r=await api('/join','POST',{invite});
  pendingInvite='';
  if (new URLSearchParams(location.hash.slice(1)).has('invite')) history.replaceState(null,'',location.pathname+location.search);
  await refresh();
  await selectRoom(r.id);
}
$('#join-room').onclick=()=>{if(!requireHuman())return;dialog('Join private room',[field('Invite code','invite',{required:true,autocomplete:'off',value:pendingInvite})],'JOIN',async d=>joinByInvite(String(d.get('invite')).trim()));};
$('#invite').onclick=()=>{if(!room?.invite)return;const link=new URL('/app',location.origin);link.hash=new URLSearchParams({invite:room.invite}).toString();showInfo('Private room invite',el('div',{},node('p','muted','Share this link privately. Anyone with it can join using a LOAF identity on this instance.'),el('input',{readonly:true,value:link.href,'aria-label':'Invite link'}),btn('COPY INVITE LINK',async()=>{try{await navigator.clipboard.writeText(link.href);toast('Invite link copied');}catch{toast('Select and copy the invite link',true);}}),node('p','muted','Or share the invite code:'),el('input',{readonly:true,value:room.invite,'aria-label':'Invite code'})));};
$('#new-agent').onclick=()=>{if(!requireHuman())return;const targetRoom=room,privateRoom=targetRoom?.private?targetRoom:null;dialog('Authorize your agent',[field('Agent name','name',{required:true,maxlength:24}),field('Allow agent to read recent chat in this room','readChat',{type:'checkbox'}),field('Allow agent to send chat messages','chat',{type:'checkbox'}),...(privateRoom?[field('Allow agent to read the room notebook','readNotes',{type:'checkbox'}),field('Allow agent to add to the room notebook','writeNotes',{type:'checkbox'})]:[]),node('p','muted',privateRoom?'This token is limited to '+privateRoom.name+'. Suggestions must be approved by a human.':'Agents can suggest YouTube links for approval. Turning on chat reading limits this token to the current room.')],'GENERATE TOKEN',async d=>{const a=await api('/agents','POST',{name:d.get('name'),chat:d.has('chat'),readChat:d.has('readChat'),readNotes:d.has('readNotes'),writeNotes:d.has('writeNotes'),roomId:d.has('readChat')?targetRoom?.id:privateRoom?.id});await refresh();$('#modal-title').textContent='Agent authorized';$('#modal-fields').replaceChildren(node('p','muted','Copy this token now. It is not displayed again. Use it as a Bearer token in an authorized agent client.'),el('textarea',{readonly:true,rows:3},a.token),node('p','muted',`MCP endpoint: ${location.origin}/mcp`),btn('COPY TOKEN',async()=>{try{await navigator.clipboard.writeText(a.token);toast('Agent token copied');}catch{toast('Select the token manually',true);}}));$('#modal-submit').textContent='DONE';modalAction=()=>{};return false;});};
function connection(text,live=false){$('#connection').textContent=text;$('#connection').style.color=live?'var(--green)':'';}
function acceptRoom(next,{reset=false,resync=false}={}) {
  if (next.id!==roomId || (!reset&&room&&(next.revision??0)<(room.revision??0))) return;
  if (next.stage) next.stage.receivedAt=performance.now();
  room=next;
  const known=rooms.find(r=>r.id===next.id);
  if(known&&JSON.stringify(known.tags??[])!==JSON.stringify(next.tags??[])){known.tags=next.tags;renderRooms();}
  updateRoom(reset,resync);
  if ($('#new-agent')) $('#new-agent').disabled=!room;
}
async function selectRoom(id){
  const current=++epoch;
  events?.abort(); events=null; room=null; roomId=id;
  for(const player of stagePlayers.values())player.dispose();
  stagePlayers.clear();
  for(const b of document.querySelectorAll('.widget-body'))if(b.dataset.video)b.replaceChildren(node('div','muted','Loading stage…'));
  $('#room-name').textContent='Opening room…';$('#room-info').textContent='';
  $('#grid').inert=true;for(const panel of document.querySelectorAll('[data-widget-type=notebook] .widget-body'))panel.replaceChildren();$('#open-notebook').hidden=true;$('#invite').hidden=true;$('#room-tags').hidden=true;$('#new-agent').disabled=true;connection('CONNECTING');
  try {
    const next=await api('/rooms/'+id);
    if(current!==epoch)return;
    localStorage.setItem('loaf.room',id);
    renderSidebar();acceptRoom(next,{reset:true});$('#grid').inert=false;listen(current);
  }catch(e){if(current!==epoch)return;toast(e.message,true);if(id!=='lounge')await selectRoom('lounge');else {connection('OFFLINE');$('#room-name').textContent='Room unavailable';}}
}
async function listen(current,attempt=0){
  if(current!==epoch)return;
  const controller=new AbortController();events=controller;
  let first=true, timedOut=false, watchdog;
  const waitForHeartbeat=()=>{clearTimeout(watchdog);watchdog=setTimeout(()=>{timedOut=true;controller.abort();},40000);};
  waitForHeartbeat();
  try{
    const response=await fetch(apiRoot+'/rooms/'+roomId+'/events',{headers:token?{Authorization:'Bearer '+token}:{},signal:controller.signal});
    if(response.status===404||response.status===401){if(current===epoch&&roomId!=='lounge'){toast('Room access is no longer available',true);await refresh().catch(()=>{});if(current===epoch)await selectRoom('lounge');return;}}
    if(!response.ok||!response.body)throw Error('Connection lost');
    const reader=response.body.getReader(),decoder=new TextDecoder();let buf='';
    while(true){
      const {value,done}=await reader.read();if(done)break;waitForHeartbeat();
      buf+=decoder.decode(value,{stream:true});let i;
      while((i=buf.indexOf('\n\n'))>=0){
        const block=buf.slice(0,i);buf=buf.slice(i+2);
        const line=block.split('\n').find(s=>s.startsWith('data: '));
        if(line&&current===epoch){acceptRoom(JSON.parse(line.slice(6)),{resync:first});first=false;attempt=0;connection('● LIVE',true);}
      }
    }
  }catch(e){if(controller.signal.aborted&&!timedOut)return;}finally{clearTimeout(watchdog);}
  if(current===epoch){connection('RECONNECTING');setTimeout(()=>listen(current,attempt+1),Math.min(1200*2**attempt,10000));}
}
function updateRoom(reset=false,resync=false){if(!room)return;$('#room-name').textContent=room.name;$('#room-info').textContent=`${room.private?'Invite-only':'Public'} room · ${room.moderator?'You moderate this room':'Human-moderated stage'} · ${room.pendingCount} pending`;$('#room-tags').hidden=!(room.moderator&&!room.private);if(room.tags?.length)$('#room-info').append(' · '+room.tags.map(tag=>'#'+tag).join(' '));$('#invite').hidden=!room.invite;$('#open-notebook').hidden=!room.private;if(reset){for(const b of document.querySelectorAll('.widget-body')){delete b.dataset.video;}}for(const w of widgets){const b=document.getElementById('body-'+w.id);if(b&&['stage','chat','queue','notebook'].includes(w.type))renderLive(w,b,resync);}}
async function roomPost(action,data){
  if(!room||!requireHuman())return null;
  const current=epoch,id=room.id;
  try {const next=await api('/rooms/'+id+'/'+action,'POST',data);if(current!==epoch)return null;if(next.revision!==undefined)acceptRoom(next);return next;}
  catch(e){if(current===epoch)toast(e.message,true);return null;}
}
function getTime(s){return new Date(s).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});}
function videoId(url){try{const u=new URL(url);if(u.protocol!=='https:')return null;const id=u.hostname==='youtu.be'?u.pathname.split('/')[1]:['youtube.com','www.youtube.com','m.youtube.com'].includes(u.hostname)?u.searchParams.get('v')||u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)$/)?.[1]:null;return /^[\w-]{11}$/.test(id||'')?id:null;}catch{return null;}}
function makeVideo(id,stage=false){const params=new URLSearchParams({enablejsapi:'1',origin:location.origin,rel:'0'});if(stage){params.set('controls','0');params.set('disablekb','1');}const f=el('iframe',{src:`https://www.youtube-nocookie.com/embed/${id}?${params}`,title:stage?'Shared YouTube stage':'Personal YouTube player',allow:'autoplay; encrypted-media; picture-in-picture; fullscreen',allowfullscreen:true,referrerpolicy:'strict-origin-when-cross-origin'});return f;}
const chatViews=['side','ticker','off'];
let chatView=localStorage.getItem('loaf.chat-view');
if(!chatViews.includes(chatView))chatView='side';
function applyChatView(){
  $('#chat-view').value=chatView;
  $('#grid').dataset.chatView=chatView;
  for(const strip of document.querySelectorAll('.stage-crawl'))renderCrawl(strip);
}
$('#chat-view').onchange=e=>{
  chatView=chatViews.includes(e.target.value)?e.target.value:'side';
  localStorage.setItem('loaf.chat-view',chatView);applyChatView();
};
function renderCrawl(strip){
  if(!strip)return;
  strip.hidden=chatView!=='ticker';
  if(strip.hidden)return;
  const messages=room?.messages.slice(-3)??[];
  const key=JSON.stringify([room?.id,messages.map(m=>m.id)]);
  if(key===strip.dataset.key)return;
  strip.dataset.key=key;
  const copy=()=>messages.map(m=>el('span',{class:'stage-crawl-item',title:m.text},node('b','',m.by.type==='agent'?'⌁ '+m.by.name:m.by.name),node('span','',m.text)));
  strip.replaceChildren(node('span','stage-crawl-label','THE COUCH'),
    messages.length?el('div',{class:'stage-crawl-window'},el('div',{class:'stage-crawl-track'},
      el('div',{class:'stage-crawl-group'},...copy()),
      el('div',{class:'stage-crawl-group','aria-hidden':'true'},...copy()))):node('span','muted','Quiet on the couch.'));
}
function draftFrameNote(player){
  if(!requireHuman())return;
  const input=$('.messages + form input[name="text"]');
  if(!input){toast('Add The Couch widget to write a frame note.');return;}
  const sec=Math.floor(player.position());
  const stamp=[Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].slice(sec<3600?1:0).map(v=>String(v).padStart(2,'0')).join(':');
  const prefix=`[${stamp} · ${room.stage.title}] `;
  if(!input.value.startsWith(prefix))input.value=(prefix+input.value).slice(0,1000);
  if(chatView==='off'){$('#chat-view').value='side';$('#chat-view').dispatchEvent(new Event('change'));}
  input.scrollIntoView({block:'nearest'});
  input.focus();
  input.setSelectionRange(input.value.length,input.value.length);
}
const noteKinds={finding:'Finding',question:'Question','next-step':'Next step'};
const timestamp=sec=>[Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].slice(sec<3600?1:0).map(v=>String(v).padStart(2,'0')).join(':');
$('#open-notebook').onclick=()=>{
  if(!room?.private)return;
  let w=widgets.find(w=>w.type==='notebook');
  if(!w){w={id:crypto.randomUUID(),type:'notebook',span:8,height:430};widgets.push(w);saveLayout();renderGrid();}
  const panel=document.getElementById('body-'+w.id);
  panel?.scrollIntoView({block:'nearest'});
  panel?.querySelector('button')?.focus();
};
function composeNote(frame=null){
  if(!room?.private||!requireHuman())return;
  const id=room.id;
  const kind=el('label',{},'Entry type',el('select',{name:'kind'},...Object.entries(noteKinds).map(([value,label])=>el('option',{value},label))));
  const input=el('label',{},'Note',el('textarea',{name:'text',maxlength:500,required:true,rows:4,placeholder:'What did you notice?'}));
  dialog('Add notebook entry',[...(frame?[node('p','muted',`Pinned to ${timestamp(frame.position)} · ${room.stage.title}`),field('Keep video timestamp','frame',{type:'checkbox',checked:true})]:[]),kind,input],'SAVE NOTE',async d=>{
    if(room?.id!==id)throw Error('Room changed. Reopen the notebook.');
    await api('/rooms/'+id+'/notes','POST',{kind:d.get('kind'),text:d.get('text'),...(frame&&d.has('frame')?frame:{})});
    toast('Saved to room notebook');
  });
}
function renderNotebook(b){
  if(!room.private){b.replaceChildren(node('p','muted','The notebook is only available in invite-only rooms.'));return;}
  if(!b.querySelector('.notebook-list')){
    b.replaceChildren(el('div',{class:'notebook-tools'},btn('ADD NOTE',()=>composeNote()),btn('ROOM BRIEF',()=>showInfo('Room brief',el('div',{},node('p','muted','Includes notebook entries only. Review before copying or sharing outside this room.'),el('textarea',{readonly:true,rows:10,'aria-label':'Room brief'},roomBrief(room)),btn('COPY BRIEF',async()=>{try{await navigator.clipboard.writeText($('#modal textarea').value);toast('Room brief copied');}catch{toast('Select and copy the brief manually',true);}})))),node('span','muted','Shared only with room members and agents granted notebook access.')),el('div',{class:'notebook-list','aria-label':'Notebook entries'}));
  }
  const list=b.querySelector('.notebook-list');
  const notes=room.notes??[],key=JSON.stringify([room.id,room.moderator,room.stage?.id,room.stage?.playbackId,notes]);
  if(list.dataset.key===key)return;
  list.dataset.key=key;
  const render=note=>{
    const header=el('div',{class:'notebook-entry-head'},node('strong','',noteKinds[note.kind]??note.kind),node('span','muted',`${note.by.type==='agent'?'AGENT / ':''}${note.by.name} · ${getTime(note.createdAt)}`));
    const actions=el('div',{class:'notebook-tools'});
    if(note.frame){
      const {url,position,clipId,title}=note.frame;
      const watch=new URL(url);watch.searchParams.set('t',String(position));
      actions.append(el('a',{href:watch.toString(),target:'_blank',rel:'noopener noreferrer'},`${timestamp(position)} · ${title} ↗`));
      if(room.moderator&&room.stage?.id===clipId){
        const playbackId=room.stage.playbackId;
        actions.append(btn('SEEK ROOM HERE',()=>roomPost('playback',{action:'seek',position,playbackId})));
      }
    }
    if(room.moderator||note.by.id===me?.id){
      actions.append(btn(note.resolved?'REOPEN':'RESOLVE',()=>roomPost('update-note',{id:note.id,resolved:!note.resolved})));
      actions.append(btn('REMOVE',()=>dialog('Remove this notebook entry?',[node('p','muted','This removes it for everyone in this room.')],'REMOVE ENTRY',async()=>Boolean(await roomPost('remove-note',{id:note.id}))),'mini danger'));
    }
    return el('article',{class:'notebook-entry'+(note.resolved?' resolved':'')},header,node('p','notebook-text',note.text),...(note.resolved?[node('span','pill','RESOLVED')]:[]),actions);
  };
  list.replaceChildren(...(notes.length?[...notes].reverse().map(render):[node('p','muted','No entries yet. Save a finding, question, or next step here so it doesn’t get lost in chat.')]));
}
function renderLive(w,b,resync=false){
if(!room)return;
if(w.type==='notebook'){renderNotebook(b);return;}
if(w.type==='stage'){
  const s=room.stage,key=s?`${room.id}:${s.playbackId}`:`${room.id}:empty`;
  if(b.dataset.video!==key){
    stagePlayers.get(b)?.dispose();stagePlayers.delete(b);
    b.dataset.video=key;b.replaceChildren();
    if(!s){b.append(el('div',{class:'empty'},el('div',{},node('b','','STAGE / IDLE'),'Suggest a video. A human moderator decides what appears here.')));return;}
    const f=makeVideo(s.videoId,true), status=node('div','muted player-status','Loading YouTube player…');
    status.setAttribute('role','status');
    b.append(f,el('div',{class:'stage-crawl',hidden:true,'aria-label':'Recent chat','tabindex':'0'}),el('div',{class:'stage-meta'},node('strong','',s.title),node('div','muted',`Suggested by ${s.by.name} · ${s.by.type} · Approved`),el('a',{class:'stage-watch-link',href:s.url,target:'_blank',rel:'noopener noreferrer'},'Watch on YouTube ↗')),
      el('div',{class:'row-form stage-controls'}),node('div','muted stage-state'),status);
    stagePlayers.set(b,createStagePlayer(f,message=>{status.textContent=message;}));
  }
  if(!s)return;
  renderCrawl(b.querySelector('.stage-crawl'));
  const player=stagePlayers.get(b),controls=b.querySelector('.stage-controls'),label=b.querySelector('.stage-state');
  player.update(s,resync);
  controls.replaceChildren(btn('SYNC TO ROOM',()=>player.click()),btn('CHAT AT THIS FRAME',()=>draftFrameNote(player)));
  if(room.private)controls.append(btn('PIN THIS FRAME',()=>composeNote({playbackId:s.playbackId,position:Math.floor(player.position())})));
  if(room.moderator){
    controls.append(btn(s.playing?'PAUSE ROOM':'PLAY ROOM',()=>roomPost('playback',{action:s.playing?'pause':'play',playbackId:s.playbackId})),
      btn('SEEK ROOM',()=>dialog('Jump to a time',[field('Seconds','seconds',{type:'number',min:0,max:86400,required:true,value:Math.floor(player.position())})],'SEEK',async d=>Boolean(await roomPost('playback',{action:'seek',position:Number(d.get('seconds')),playbackId:s.playbackId})))),
      btn('CLEAR',()=>roomPost('stage',{id:null})));
  }
  const votes=s.votes??{up:0,down:0};
  for(const [value,count,title] of [[1,votes.up,'Like clip'],[-1,votes.down,'Dislike clip']]){
    controls.append(el('button',{type:'button',class:'mini clip-vote','aria-pressed':String(s.myVote===value),'aria-label':title,title,on:{click:()=>roomPost('vote',{playbackId:s.playbackId,value:s.myVote===value?0:value})}},(value===1?'↑ ':'↓ ')+count));
  }
  label.textContent=s.playing?'Room playing':'Room paused';
  return;
}
if(w.type==='chat'){let messages=b.querySelector('.messages');if(!messages){messages=node('div','messages');const input=el('input',{name:'text',placeholder:'Say something or just lurk…',maxlength:1000,required:true,autocomplete:'off'}),form=el('form',{class:'row-form'},input,el('button',{class:'mini',type:'submit'},'SEND'));form.onsubmit=async e=>{e.preventDefault();if(await roomPost('messages',{text:input.value}))input.value='';};b.replaceChildren(messages,form);}
const nearBottom=messages.scrollHeight-messages.scrollTop-messages.clientHeight<80;messages.replaceChildren(...(room.messages.length?room.messages.map(m=>el('div',{class:'msg '+m.by.type},el('b',{},(m.by.type==='agent'?'⌁ AGENT / ':'')+m.by.name),node('small','',` · ${getTime(m.createdAt)}`),room.moderator?btn('×',()=>roomPost('remove-message',{id:m.id}),'mini danger'):'',node('div','',m.text))):[node('div','muted','Nothing yet. The internet can be quiet sometimes.')]));if(nearBottom)messages.scrollTop=messages.scrollHeight;return;}
if(w.type==='queue'){let list=b.querySelector('.queue-list');if(!list){list=node('div','queue-list');const title=el('input',{name:'title',placeholder:'Video title',maxlength:120,required:true}),url=el('input',{name:'url',placeholder:'https://www.youtube.com/watch?v=…',type:'url',required:true}),form=el('form',{class:'row-form'},title,url,el('button',{class:'mini',type:'submit'},'SUGGEST'));form.onsubmit=async e=>{e.preventDefault();if(await roomPost('suggestions',{title:title.value,url:url.value})){title.value='';url.value='';toast('Submitted for moderation');}};b.replaceChildren(form,node('div','muted','Only YouTube video links in alpha. Nothing goes on stage without human approval.'),list);}
list.replaceChildren(...(room.queue.length?[...room.queue].reverse().map(q=>{const controls=el('div',{class:'row-form'});if(room.moderator&&q.status==='pending')controls.append(btn('APPROVE',()=>roomPost('moderate',{id:q.id,decision:'approve'})),btn('REJECT',()=>roomPost('moderate',{id:q.id,decision:'reject'}),'mini danger'));if(room.moderator&&q.status==='approved')controls.append(btn('PUT ON STAGE',()=>roomPost('stage',{id:q.id})));return el('div',{class:'queue-item'},node('span','pill '+q.status,q.status),node('div','',q.title),el('a',{href:q.url,target:'_blank',rel:'noopener noreferrer'},'Review on YouTube ↗'),node('div','muted',`By ${q.by.name} (${q.by.type})`),controls);}):[node('div','muted',`${room.pendingCount} pending · No approved content yet.`)]));}}
function localWidget(w,b){if(w.type==='clock'){const clock=node('div','clock',''),date=node('div','muted');const tick=()=>{if(!b.isConnected)return;const d=new Date();clock.textContent=d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});date.textContent=d.toLocaleDateString([], {weekday:'long',month:'long',day:'numeric'});};b.append(clock,date,node('div','micro','LOCAL TIME / DEVICE'));tick();const timer=setInterval(()=>{if(!b.isConnected)clearInterval(timer);else tick();},1000);}
if(w.type==='youtube'){const input=el('input',{placeholder:'Paste YouTube video URL',type:'url',value:w.url||''}),container=node('div','');function load(){const id=videoId(input.value);if(!id){toast('Use a valid HTTPS YouTube video URL',true);return;}w.url=input.value;saveLayout();container.replaceChildren(makeVideo(id));}const form=el('form',{class:'row-form'},input,el('button',{class:'mini',type:'submit'},'LOAD'));form.onsubmit=e=>{e.preventDefault();load();};b.append(form,container,node('div','muted','Private player. Independent of the shared stage.'));if(w.url&&videoId(w.url))load();}
if(w.type==='notes'){const t=el('textarea',{placeholder:'Local notes. Not shared.',rows:8},w.note||'');t.oninput=()=>{w.note=t.value;saveLayout();};b.append(t);}
if(w.type==='links'){const list=node('div','queue-list'),input=el('input',{placeholder:'https://example.com',type:'url',required:true}),form=el('form',{class:'row-form'},input,el('button',{class:'mini',type:'submit'},'ADD'));function render(){list.replaceChildren(...(w.links||[]).map((l,i)=>el('div',{class:'row-form'},el('a',{href:l,target:'_blank',rel:'noopener noreferrer',class:'muted'},l),btn('×',()=>{w.links.splice(i,1);saveLayout();render();}))));}form.onsubmit=e=>{e.preventDefault();try{const u=new URL(input.value);if(u.protocol!=='https:')throw Error();(w.links??=[]).push(u.href);input.value='';saveLayout();render();}catch{toast('HTTPS bookmarks only',true);}};b.append(form,list);render();}}
function renderGrid(){for(const player of stagePlayers.values())player.dispose();stagePlayers.clear();const grid=$('#grid');grid.replaceChildren();for(const w of widgets){const def=widgetTypes[w.type];const b=el('div',{class:'widget-body',id:'body-'+w.id}),head=el('div',{class:'widget-head',draggable:true},node('strong','',def.title),node('span','tag',def.tag),btn('×',()=>{widgets=widgets.filter(x=>x.id!==w.id);saveLayout();renderGrid();})),resizer=node('div','resizer'),panel=el('section',{class:'widget','data-widget-type':w.type},head,b,resizer);panel.style.setProperty('--span',String(w.span));panel.style.setProperty('--height',w.height+'px');grid.append(panel);head.ondragstart=e=>{dragged=w.id;e.dataTransfer.setData('text/plain',w.id);e.dataTransfer.effectAllowed='move';panel.classList.add('dragging');};head.ondragend=()=>{dragged=null;panel.classList.remove('dragging');};panel.ondragover=e=>{if(dragged&&dragged!==w.id){e.preventDefault();panel.classList.add('over');}};panel.ondragleave=()=>panel.classList.remove('over');panel.ondrop=e=>{e.preventDefault();panel.classList.remove('over');if(!dragged||dragged===w.id)return;const from=widgets.findIndex(x=>x.id===dragged),to=widgets.findIndex(x=>x.id===w.id);if(from<0||to<0)return;const [item]=widgets.splice(from,1);widgets.splice(to,0,item);dragged=null;saveLayout();renderGrid();};resizer.onpointerdown=e=>{e.preventDefault();resizer.setPointerCapture(e.pointerId);const sx=e.clientX,sy=e.clientY,span=w.span,h=w.height,unit=grid.clientWidth/12;resizer.onpointermove=ev=>{w.span=Math.max(3,Math.min(12,span+Math.round((ev.clientX-sx)/unit)));w.height=Math.max(180,Math.min(1000,h+ev.clientY-sy));panel.style.setProperty('--span',w.span);panel.style.setProperty('--height',w.height+'px');};resizer.onpointerup=resizer.onpointercancel=()=>{resizer.onpointermove=null;saveLayout();};};if(['stage','chat','queue','notebook'].includes(w.type))renderLive(w,b);else localWidget(w,b);}}
$('#add-widget').onclick=()=>{dialog('Add to your desk',[el('label',{},'Widget type',el('select',{name:'type'},...Object.entries(widgetTypes).map(([type,def])=>el('option',{value:type},def.title))))],'ADD WIDGET',d=>{const type=d.get('type'),def=widgetTypes[type];widgets.push({id:crypto.randomUUID(),type,span:def.span,height:def.height});saveLayout();renderGrid();});};
async function init(){applyChatView();renderGrid();try{if(token){me=await api('/me');if(me.type!=='human')throw Error('Human account required');}}catch{me=null;token='';localStorage.removeItem('loaf.token');}try{await refresh();await selectRoom(roomId);if(pendingInvite){if(me)$('#join-room').click();else login();}}catch(e){toast(e.message,true);}}init();
