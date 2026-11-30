const ACTIVE_MS = 60_000;
const AWAY_MS = 300_000;
const MAX_EVENTS = 8;
const EVENTS = new Set(['connected', 'discovered', 'stage-read', 'chat-read', 'suggested', 'chatted', 'room-stream', 'notes-read', 'noted']);

export function recordAgentActivity(agent, event, now = Date.now()) {
  if (!agent) return false;
  const last = agent.activity?.lastSeen ?? null;
  const at = Math.max(last ?? now, now);
  const previous = agent.activity?.events ?? [];
  const next = { lastSeen: at, events: previous };
  if (EVENTS.has(event)) {
    // Don't let repetitive polls crowd out submissions and chat messages.
    const duplicate = ['connected','discovered','stage-read','chat-read','room-stream','notes-read'].includes(event)
      && previous.some(item => item.kind === event && at - item.at < 45_000);
    if (!duplicate) next.events = [{ kind: event, at }, ...previous].slice(0, MAX_EVENTS);
  }
  agent.activity = next;
  return true;
}

export function summarizeAgent(agent, time = Date.now()) {
  const last = agent.activity?.lastSeen ?? null;
  const elapsed = last === null ? null : Math.max(0, time - last);
  const status = elapsed === null ? 'never' : elapsed < ACTIVE_MS ? 'active' : elapsed < AWAY_MS ? 'away' : 'offline';
  return {
    id: agent.id, name: agent.name, scopes: agent.scopes, roomId: agent.roomId ?? null,
    createdAt: agent.createdAt, status, lastSeen: last === null ? null : new Date(last).toISOString(),
    recentActivity: (agent.activity?.events ?? []).map(item => ({ kind: item.kind, at: new Date(item.at).toISOString() })),
  };
}
