import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPlayback, positionAt } from '../server/playback.mjs';

test('server clock owns play, pause and seek across reconnects', () => {
  const start=10000;
  const base={playbackId:'current',playing:false,position:8,updatedAt:new Date(start).toISOString()};
  const run=(stage,action,time,position)=>applyPlayback(stage,{action,position,playbackId:'current'},time);
  const playing=run(base,'play',start);
  assert.equal(positionAt(playing,start+5000),13);
  const paused=run(playing,'pause',start+5000);
  assert.equal(positionAt(paused,start+9000),13);
  const sought=run(paused,'seek',start+9000,45);
  assert.equal(sought.playing,false);
  assert.equal(positionAt(sought,start+10000),45);
  assert.equal(sought.timelineRevision,3);
  assert.equal(applyPlayback(sought,{playbackId:'previous',action:'play'},start+10000),null);
});
