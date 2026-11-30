import test from 'node:test';
import assert from 'node:assert/strict';
import { youtubeErrorMessage } from '../apps/web/public/stage-player.js';

test('YouTube restriction and setup errors explain different next steps',()=>{
 assert.match(youtubeErrorMessage(101),/101: The owner does not allow/);
 assert.match(youtubeErrorMessage(150),/150: The owner does not allow/);
 assert.match(youtubeErrorMessage(153),/153: YouTube did not receive/);
 assert.match(youtubeErrorMessage(100),/missing, private, or removed/);
 assert.match(youtubeErrorMessage(undefined),/could not play/);
});
