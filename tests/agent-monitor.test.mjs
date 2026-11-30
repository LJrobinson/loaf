import test from 'node:test';
import assert from 'node:assert/strict';
import { recordAgentActivity, summarizeAgent } from '../server/agent-monitor.mjs';

test('presence reflects recent contact, not simulated connections', () => {
  const a={id:'agent',name:'Test agent',scopes:['suggest'],tokenHash:'not included'};
  const t=1000000;
  assert.equal(summarizeAgent(a,t).status,'never');
  for (const kind of ['connected','connected','discovered','suggested','chatted'])recordAgentActivity(a,kind,t);
  recordAgentActivity(a,undefined,t+1000);
  const live=summarizeAgent(a,t+1000);
  assert.equal(live.status,'active');
  assert.equal(live.lastSeen,new Date(t+1000).toISOString());
  assert.deepEqual(live.recentActivity.map(e=>e.kind),['chatted','suggested','discovered','connected']);
  assert.equal(live.tokenHash,undefined);
  assert.equal(summarizeAgent(a,t+60_999).status,'active');
  assert.equal(summarizeAgent(a,t+61_000).status,'away');
  assert.equal(summarizeAgent(a,t+301_000).status,'offline');
  for(let i=0;i<12;i++)recordAgentActivity(a,'suggested',t+1000+i);
  assert.equal(summarizeAgent(a).recentActivity.length,8);
});
