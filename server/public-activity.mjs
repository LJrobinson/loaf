import { randomUUID } from 'node:crypto';
const EVENT_LIMIT = 120;
const RESULT_LIMIT = 30;

export function voteTotals(approved) {
  let up = 0, down = 0;
  for (const value of Object.values(approved?.votes ?? {})) {
    if (value === 1) up++;
    else if (value === -1) down++;
  }
  return { up, down, score: up - down };
}

export function publishActivity(state, room, kind, clip = null) {
  if (room.private) return;
  // A replay of the same clip stays one row rather than flooding the feed.
  const prior = (state.publicActivity ?? []).filter(e =>
    e.roomId !== room.id || e.kind !== kind || (kind === 'clip' && e.clipId !== clip?.id));
  state.publicActivity = [{ id: randomUUID(), roomId: room.id, kind, clipId: clip?.id ?? null,
    at: new Date().toISOString() }, ...prior].slice(0, EVENT_LIMIT);
}

export function getPublicActivity(state, {tag,sort='recent'} = {}) {
  const projected = [];
  for (const e of state.publicActivity ?? []) {
    const room = state.rooms[e.roomId];
    if (!room || room.private || (tag && !(room.tags ?? []).includes(tag))) continue;
    const item = e.kind === 'clip' ? room.queue.find(q => q.id === e.clipId && q.status === 'approved') : null;
    if (e.kind === 'clip' && !item) continue;
    projected.push({ id: e.id, kind: e.kind, at: e.at,
      room: { id: room.id, name: room.name, tags: room.tags ?? [] },
      ...(item ? { clip: { title: item.title, url: item.url, votes: voteTotals(item) } } : {}) });
  }
  if (sort === 'top') return projected.filter(e => e.clip).sort((a,b)=>b.clip.votes.score-a.clip.votes.score||b.at.localeCompare(a.at)).slice(0,RESULT_LIMIT);
  return projected.slice(0,RESULT_LIMIT);
}
