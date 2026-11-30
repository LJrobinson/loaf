import { randomUUID } from 'node:crypto';

export const durationLimit = 86400;
export function stageItem(item) {
  return { ...item, playbackId: randomUUID(), timelineRevision: 0, playing: false, position: 0, updatedAt: new Date().toISOString() };
}
export function positionAt(stage, time) {
  return Math.min(durationLimit, stage.position + (stage.playing ? Math.max(0, (time - Date.parse(stage.updatedAt)) / 1000) : 0));
}
export function applyPlayback(stage, command, time = Date.now()) {
  if (stage.playbackId !== command.playbackId) return null;
  let playing = stage.playing, position = positionAt(stage, time);
  if (command.action === 'play') playing = true;
  if (command.action === 'pause') playing = false;
  if (command.action === 'seek') position = command.position;
  return { ...stage, position, playing, timelineRevision: (stage.timelineRevision ?? 0) + 1, updatedAt: new Date(time).toISOString() };
}
