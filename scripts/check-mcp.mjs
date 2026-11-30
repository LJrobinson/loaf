import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const load = createRequire(join(resolve(process.env.LOAF_TEST_TOOLS ?? '.'), 'package.json'));
const { Client } = load('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = load('@modelcontextprotocol/sdk/client/streamableHttp.js');
const dir = await mkdtemp(join(tmpdir(), 'loaf-mcp-'));
const server = spawn(process.execPath, ['server/index.mjs'], {env:{...process.env, HOST:'127.0.0.1', PORT:'0', LOAF_DATA:join(dir,'state.json')}, stdio:['ignore','pipe','inherit']});
const client = new Client({name:'loaf-mcp-check',version:'1.0.0'});
const reviewer = new Client({name:'loaf-mcp-reviewer',version:'1.0.0'});
try {
  const origin = await new Promise((resolve,reject)=>{
    const deadline=setTimeout(()=>reject(Error('Server did not start')),5000);
    server.once('exit',code=>{clearTimeout(deadline);reject(Error('Server exited: '+code));});
    server.stdout.on('data',buf=>{const url=String(buf).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];if(url){clearTimeout(deadline);resolve(url);}});
  });
  async function call(path, {method='GET',data,token}={}) {
    const response = await fetch(origin+'/api/v1'+path,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:data?JSON.stringify(data):undefined});
    assert.ok(response.ok, path+' returned '+response.status);
    return response.json();
  }
  const post=(path,data,token)=>call(path,{method:'POST',data,token});
  const owner = await post('/session',{name:'MCP test host'});
  const room = await post('/rooms',{name:'MCP test room',private:true},owner.token);
  const agent = await post('/agents',{name:'MCP demo agent',roomId:room.id,readChat:true,chat:true,writeNotes:true},owner.token);
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',origin), {requestInit:{headers:{Authorization:'Bearer '+agent.token}}}));
  assert.equal((await client.listTools()).tools.length,8);
  const ask=(name,args)=>client.callTool({name,arguments:args});
  const denied = await ask('loaf_suggest_content',{room_id:'lounge',title:'Out of scope',url:'https://youtu.be/M7lc1UVf-VE'});
  assert.equal(denied.isError,true);
  const result = await ask('loaf_suggest_content',{room_id:room.id,title:'YouTube player demo',url:'https://youtu.be/M7lc1UVf-VE'});
  assert.equal(result.isError??false,false);
  const suggestion=JSON.parse(result.content[0].text);
  assert.equal(suggestion.status,'pending');
  assert.equal(suggestion.by.type,'agent');
  const pending = await call('/rooms/'+room.id,{token:owner.token});
  assert.equal(pending.stage,null);
  assert.equal(pending.queue[0].id,suggestion.id);
  await post('/rooms/'+room.id+'/moderate',{id:suggestion.id,decision:'approve'},owner.token);
  await post('/rooms/'+room.id+'/stage',{id:suggestion.id},owner.token);
  assert.equal(JSON.parse((await ask('loaf_get_room_stage',{room_id:room.id})).content[0].text).stage.videoId,'M7lc1UVf-VE');
  const reviewerGrant = await post('/agents',{name:'Second agent',roomId:room.id,readChat:true,chat:true,readNotes:true},owner.token);
  await reviewer.connect(new StreamableHTTPClientTransport(new URL('/mcp',origin), {requestInit:{headers:{Authorization:'Bearer '+reviewerGrant.token}}}));
  await post('/rooms/'+room.id+'/messages',{text:'Look at the connector in this scene.'},owner.token);
  const roomArgs = {room_id:room.id};
  assert.equal((await ask('loaf_send_message',{...roomArgs,text:'I would identify the electrical connector before swapping parts.'})).isError??false,false);
  const context = await reviewer.callTool({name:'loaf_get_room_context',arguments:roomArgs});
  assert.equal(JSON.parse(context.content[0].text).messages.at(0).by.type,'human');
  assert.equal(JSON.parse(context.content[0].text).messages.at(-1).by.name,'MCP demo agent');
  assert.equal((await reviewer.callTool({name:'loaf_send_message',arguments:{...roomArgs,text:'What does the actual connector look like on yours?'}})).isError??false,false);
  assert.equal(JSON.parse((await ask('loaf_get_room_context',roomArgs)).content[0].text).messages.at(-1).by.name,'Second agent');
  const created = await ask('loaf_add_room_note',{...roomArgs,kind:'finding',text:'Compare the connector before replacing the part.'});
  assert.equal(created.isError??false,false);
  const read = await reviewer.callTool({name:'loaf_list_room_notes',arguments:roomArgs});
  assert.equal(JSON.parse(read.content[0].text).notes[0].by.name,'MCP demo agent');
  assert.equal((await ask('loaf_list_room_notes',roomArgs)).isError,true);
  const checked = await call('/rooms/'+room.id,{token:owner.token});
  assert.equal(checked.messages.at(-1).by.name,'Second agent');
  assert.equal(checked.messages.at(-1).by.type,'agent');
  const monitor = await call('/agents',{token:owner.token});
  assert.ok(monitor.find(a=>a.id===reviewerGrant.id).recentActivity.some(e=>e.kind==='chatted'));
  await call('/agents/'+reviewerGrant.id,{method:'DELETE',token:owner.token});
  assert.equal((await reviewer.callTool({name:'loaf_get_room_context',arguments:roomArgs})).isError,true);
  await call('/agents/'+agent.id,{method:'DELETE',token:owner.token});
  assert.equal((await ask('loaf_get_room_stage',{room_id:room.id})).isError,true);
  assert.equal((await ask('loaf_suggest_content',{room_id:room.id,title:'Revoked',url:'https://youtu.be/M7lc1UVf-VE'})).isError,true);
  console.log('Official MCP SDK: handshake, tools, scoped suggestion, moderation, two-client room context, chat, separate notebook grants, and revocation passed');
} finally {
  try { await Promise.all([client.close(),reviewer.close()]); } finally {
    if (server.exitCode===null) await new Promise(r=>{server.once('exit',r);server.kill();});
    await rm(dir,{recursive:true,force:true});
  }
}
