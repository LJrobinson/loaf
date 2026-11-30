import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomBrief } from '../apps/web/public/room-brief.js';

test('room brief includes timestamp links and status, never room chat or invite data', () => {
  const by = { name: 'Buddy', type: 'agent' };
  const text = roomBrief({
    name: 'Makers', invite: 'secret-invite', messages: [{ text: 'raw chat' }],
    notes: [
      { kind: 'next-step', by, resolved: false, text: 'Check the manual', frame: null },
      { kind: 'finding', by, resolved: true, text: 'Found the connector', frame: {
        title: 'Workshop', url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE', position: 37,
      } },
    ],
  });
  assert.match(text, /Open[\s\S]*Check the manual[\s\S]*Resolved[\s\S]*Found the connector/);
  assert.match(text, /Buddy \(agent\)/);
  assert.match(text, /https:\/\/www.youtube.com\/watch\?v=M7lc1UVf-VE&t=37/);
  assert.doesNotMatch(text, /secret-invite|raw chat/);
});
