export const NOTE_KINDS = ['finding', 'question', 'next-step'];
export const NOTE_LIMIT = 100;

export function canReadNotebook(room, user) {
  return Boolean(room.private && user && (user.type === 'human' ||
    (user.roomId === room.id && user.scopes.includes('read_notes'))));
}

export function canWriteNotebook(room, user) {
  return Boolean(room.private && user && (user.type === 'human' ||
    (user.roomId === room.id && user.scopes.includes('write_notes'))));
}
