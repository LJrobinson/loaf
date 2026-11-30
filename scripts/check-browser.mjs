import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const load = createRequire(join(resolve(process.env.LOAF_TEST_TOOLS ?? '.'), 'package.json'));
const { chromium } = load('playwright');
const dir = await mkdtemp(join(tmpdir(), 'loaf-browser-'));
const server = spawn(process.execPath, ['server/index.mjs'], {env:{...process.env, HOST:'127.0.0.1', PORT:'0', LOAF_DATA:join(dir,'state.json')},stdio:['ignore','pipe','inherit']});
let browser;
try {
  const origin = await new Promise((resolve,reject)=>{
    const deadline=setTimeout(()=>reject(Error('Server did not start')),5000);
    server.once('exit',code=>{clearTimeout(deadline);reject(Error('Server exited: '+code));});
    server.stdout.on('data',buf=>{const url=String(buf).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];if(url){clearTimeout(deadline);resolve(url);}});
  });
  browser=await chromium.launch({...(process.env.LOAF_CHROMIUM?{executablePath:process.env.LOAF_CHROMIUM}:{}),args:['--no-sandbox']});
  const errors=[];
  async function page() {
    const context=await browser.newContext();
    await context.route('https://www.youtube-nocookie.com/**',r=>r.fulfill({contentType:'text/html',body:'<title>Player test frame</title>'}));
    await context.route('https://www.youtube.com/iframe_api',r=>r.fulfill({contentType:'text/javascript',body:`
      globalThis.YT={Player:class {
        constructor(frame,{events}){this.frame=frame; this.state=2; this.time=0; globalThis.testPlayer=this; queueMicrotask(events.onReady);}
        getPlayerState(){return this.state;} getDuration(){return 480;}
        getCurrentTime(){return this.time+(this.state===1?(performance.now()-this.start)/1000:0);}
        seekTo(t){this.time=t;this.start=performance.now();}
        playVideo(){this.time=this.getCurrentTime();this.start=performance.now();this.state=1;}
        pauseVideo(){this.time=this.getCurrentTime();this.state=2;}
        destroy(){this.frame.remove();}
      }};
      globalThis.onYouTubeIframeAPIReady();
    `}));
    const p=await context.newPage();p.on('pageerror',err=>errors.push(err.message));return p;
  }
  const host=await page(),guest=await page();
  await guest.addInitScript(()=>{
    const original=globalThis.fetch;
    globalThis.fetch=(input,options={})=>{
      if(!String(input).endsWith('/events'))return original(input,options);
      if(globalThis.offlineStream)return Promise.reject(Error('Simulated connection loss'));
      const control=new AbortController();globalThis.disconnectStream=()=>{globalThis.offlineStream=true;control.abort();};
      return original(input,{...options,signal:options.signal?AbortSignal.any([control.signal,options.signal]):control.signal});
    };
  });
  const button=(page,name)=>page.getByRole('button',{name,exact:true});
  async function signUp(p,name){await p.getByLabel('Screen name',{exact:true}).fill(name);await button(p,'CREATE IDENTITY').click();}
  await host.goto(origin+'/app');
  await button(host,'JOIN LOAF').click();
  await button(host,'CREATE SCREEN NAME').click();
  await signUp(host,'Loaf host');
  await button(host,'+ Create room').click();
  assert.ok(await host.getByLabel('Invite only').isChecked());
  await host.getByLabel('Room name').fill('Race night');
  await button(host,'CREATE ROOM').click();
  await host.getByRole('heading',{name:'Race night'}).waitFor();
  await button(host,'INVITE FRIEND').click();
  const link=await host.getByRole('textbox',{name:'Invite link'}).inputValue();
  await button(host,'CLOSE').click();
  await guest.goto(link);
  await signUp(guest,'Loaf guest');
  await guest.getByRole('heading',{name:'Race night'}).waitFor();
  assert.equal(new URL(guest.url()).hash,'');
  await guest.locator('input[name=title]').fill('Player demo');
  await guest.locator('input[name=url]').fill('https://youtu.be/M7lc1UVf-VE');
  await button(guest,'SUGGEST').click();
  await button(host,'APPROVE').click();
  await button(host,'PUT ON STAGE').click();
  await guest.waitForFunction(()=>window.testPlayer?.state===2);
  await button(host,'PLAY ROOM').click();
  await Promise.all([host.waitForFunction(()=>window.testPlayer?.state===1),guest.waitForFunction(()=>window.testPlayer?.state===1)]);
  await guest.evaluate(()=>disconnectStream());
  await guest.getByText('RECONNECTING',{exact:true}).waitFor();
  await host.locator('input[name=text]').fill('Welcome back!');
  await button(host,'SEND').click();
  await button(host,'SEEK ROOM').click();
  await host.getByLabel('Seconds').fill('45');
  await button(host,'SEEK').click();
  await host.waitForFunction(()=>window.testPlayer?.getCurrentTime()>=45);
  await guest.evaluate(()=>{globalThis.offlineStream=false;});
  await guest.getByText('Welcome back!',{exact:true}).waitFor();
  await guest.waitForFunction(()=>window.testPlayer?.getCurrentTime()>=45);
  assert.ok(Math.abs(await host.evaluate(()=>testPlayer.getCurrentTime())-await guest.evaluate(()=>testPlayer.getCurrentTime()))<2);
  await button(host,'PAUSE ROOM').click();
  await guest.waitForFunction(()=>window.testPlayer?.state===2);
  assert.deepEqual(errors,[]);
  console.log('Two Chromium profiles: invite link, moderation, play/pause/seek, chat and reconnect passed (mock YouTube player).');
} finally {
  await browser?.close();
  if(server.exitCode===null)await new Promise(r=>{server.once('exit',r);server.kill();});
  await rm(dir,{recursive:true,force:true});
}
