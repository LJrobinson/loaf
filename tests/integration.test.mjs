import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'loaf-test-'));let child,origin;const path='/api/v1';
async function req(p,method='GET',data,token){const r=await fetch(origin+p,{method,headers:{...(token?{Authorization:`Bearer ${token}`}:{ }),...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{})});return [r.status,await r.json()];}
async function boot(){child=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,PORT:'0',LOAF_DATA:join(dir,'state.json'),HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('server startup timeout')),5000);child.stdout.on('data',d=>{const m=String(d).match(/http:\/\/127\.0\.0\.1:(\d+)/);if(m){origin='http://127.0.0.1:'+m[1];clearTimeout(timer);resolve();}});child.on('error',reject);child.on('exit',code=>{clearTimeout(timer);reject(Error(`server exited ${code}`));});});}
async function stop(){if(child?.exitCode===null){const p=new Promise(r=>child.once('exit',r));child.kill();await p;}}
before(boot);after(async()=>{await stop();rmSync(dir,{recursive:true,force:true});});
test('alpha: discovery, owner authorization, shared stage, private rooms, SSE, MCP, persistence',async()=>{
 assert.equal((await fetch(origin+'/')).status,200);assert.equal((await fetch(origin+'/app')).status,200);assert.match(await (await fetch(origin+'/llms.txt')).text(),/Rest your tokens/);assert.equal((await req('/.well-known/loaf.json'))[1].name,'LOAF');assert.equal((await req('/openapi.json'))[1].openapi,'3.1.0');
 const [hs,owner]=await req(path+'/session','POST',{name:'Owner'});assert.equal(hs,201);const [,guest]=await req(path+'/session','POST',{name:'Guest'});assert.equal((await req(path+'/session','POST',{name:'owner'}))[0],409);
 const [,room]=await req(path+'/rooms','POST',{name:'Race day'},owner.token),r=path+'/rooms/'+room.id;assert.equal(room.moderator,true);
 assert.equal((await req(r+'/messages','POST',{text:'hello'}))[0],401);assert.equal((await req(r+'/suggestions','POST',{title:'Bad',url:'https://example.com/evil'},guest.token))[0],400);
 const [,agent]=await req(path+'/agents','POST',{name:'Kilo'},owner.token);assert.equal((await req(r+'/messages','POST',{text:'Hi'},agent.token))[0],403);
 const [,proposal]=await req(r+'/suggestions','POST',{title:'Video',url:'https://youtu.be/dQw4w9WgXcQ'},agent.token);assert.equal(proposal.by.type,'agent');assert.equal(proposal.status,'pending');assert.equal((await req(r,'GET',null,guest.token))[1].queue.length,0);
 assert.equal((await req(r+'/stage','POST',{id:proposal.id},owner.token))[0],400);assert.equal((await req(r+'/moderate','POST',{id:proposal.id,decision:'approve'},guest.token))[0],403);assert.equal((await req(r+'/moderate','POST',{id:proposal.id,decision:'approve'},agent.token))[0],403);
 assert.equal((await req(r+'/moderate','POST',{id:proposal.id,decision:'approve'},owner.token))[0],200);assert.equal((await req(r+'/stage','POST',{id:proposal.id},owner.token))[0],200);assert.equal((await req(r,'GET'))[1].stage.videoId,'dQw4w9WgXcQ');
 assert.equal((await req(r+'/playback','POST',{action:'seek',playbackId:(await req(r,'GET'))[1].stage.playbackId,position:22},owner.token))[0],200);const stage=(await req(r,'GET'))[1].stage;assert.equal(stage.position,22);assert.equal((await req(r+'/playback','POST',{action:'play',playbackId:stage.playbackId},owner.token))[0],200);assert.equal((await req(r,'GET'))[1].stage.playing,true);
 const ctl=new AbortController(),stream=await fetch(origin+r+'/events',{headers:{Authorization:'Bearer '+guest.token},signal:ctl.signal});assert.equal(stream.status,200);const reader=stream.body.getReader();await reader.read();await req(r+'/messages','POST',{text:'hello real time'},owner.token);const event=await reader.read();assert.match(new TextDecoder().decode(event.value),/hello real time/);ctl.abort();
 const [,priv]=await req(path+'/rooms','POST',{name:'Private',private:true},owner.token);assert.equal((await req(path+'/rooms/'+priv.id,'GET',null,guest.token))[0],404);assert.equal((await req(path+'/join','POST',{invite:priv.invite},guest.token))[0],200);assert.equal((await req(path+'/rooms/'+priv.id,'GET',null,guest.token))[0],200);
 const [mstatus,mcp]=await req('/mcp','POST',{jsonrpc:'2.0',id:1,method:'tools/list'});assert.equal(mstatus,200);assert.equal(mcp.result.tools.length,4);const [,tool]=await req('/mcp','POST',{jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'loaf_suggest_content',arguments:{room_id:room.id,title:'Agent pick',url:'https://www.youtube.com/watch?v=dQw4w9WgXcQ'}}},agent.token);assert.equal(JSON.parse(tool.result.content[0].text).status,'pending');
 assert.equal((await req(path+'/agents/'+agent.id,'DELETE',null,owner.token))[0],200);assert.equal((await req(r+'/suggestions','POST',{title:'Revoked',url:'https://youtu.be/dQw4w9WgXcQ'},agent.token))[0],401);
 await stop();await boot();assert.equal((await req(r,'GET'))[1].messages[0].text,'hello real time');assert.equal((await req(r,'GET'))[1].stage.videoId,'dQw4w9WgXcQ');assert.equal((await req(path+'/me','GET',null,owner.token))[0],200);
});

test('private hangout reconnects to current playback and chat; permissions stay scoped', async () => {
 const [,host]=await req(path+'/session','POST',{name:'Host2'}), [,friend]=await req(path+'/session','POST',{name:'Friend2'});
 const [,room]=await req(path+'/rooms','POST',{name:'Private Hangout',private:true},host.token);
 const r=path+'/rooms/'+room.id;
 assert.equal((await req(r,'GET',null,friend.token))[0],404);
 await req(path+'/join','POST',{invite:room.invite},friend.token);
 const [,agent]=await req(path+'/agents','POST',{name:'Private guest agent',roomId:room.id},host.token);
 assert.deepEqual(agent.scopes,['suggest']);
 assert.deepEqual((await req(path+'/rooms','GET',null,agent.token))[1].map(x=>x.id),[room.id]);
 const [forbidden]=await req(path+'/rooms/lounge/suggestions','POST',{title:'No',url:'https://youtu.be/dQw4w9WgXcQ'},agent.token);
 assert.equal(forbidden,404);
 const [,item]=await req(r+'/suggestions','POST',{title:'Test',url:'https://youtu.be/dQw4w9WgXcQ'},agent.token);
 assert.equal(item.status,'pending');
 assert.equal((await req(r+'/stage','POST',{id:item.id},host.token))[0],400);
 await req(r+'/moderate','POST',{id:item.id,decision:'approve'},host.token);
 const [,staged]=await req(r+'/stage','POST',{id:item.id},host.token);
 const playbackId=staged.stage.playbackId;
 assert.equal((await req(r+'/playback','POST',{action:'play',playbackId},friend.token))[0],403);
 await req(r+'/playback','POST',{action:'seek',position:45,playbackId},host.token);
 await req(r+'/playback','POST',{action:'play',playbackId},host.token);
 const [,before]=await req(r,'GET',null,friend.token);
 await req(r+'/messages','POST',{text:'While you were away'},host.token);
 const stream=await fetch(origin+r+'/events',{headers:{Authorization:'Bearer '+friend.token}});
 const reader=stream.body.getReader();
 const {value}=await reader.read();await reader.cancel();
 const snapshot=JSON.parse(new TextDecoder().decode(value).match(/^data: (.+)$/m)[1]);
 assert.equal(snapshot.messages.at(-1).text,'While you were away');
 assert.equal(snapshot.stage.playbackId,playbackId);
 assert.equal(snapshot.stage.playing,true);
 assert.ok(snapshot.stage.position>=before.stage.position);
 assert.ok(snapshot.revision>before.revision);
 assert.equal(snapshot.invite,null);
 await req(r+'/stage','POST',{id:item.id},host.token);
 assert.equal((await req(r+'/playback','POST',{action:'pause',playbackId},host.token))[0],409);
});
