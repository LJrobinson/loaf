// Export intentionally includes only notebook entries, never chat or membership.
export function roomBrief(room) {
  const headings = { finding: 'Finding', question: 'Question', 'next-step': 'Next step' };
  const lines = [`LOAF room notebook: ${room.name}`, 'Private room material. Review before sharing.', ''];
  for (const [title, status] of [['Open', false], ['Resolved', true]]) {
    const notes = (room.notes ?? []).filter(note => note.resolved === status);
    if (!notes.length) continue;
    lines.push(title, '═'.repeat(title.length));
    for (const note of notes) {
      lines.push(`${headings[note.kind] ?? 'Note'} · ${note.by.name} (${note.by.type})`, note.text);
      if (note.frame) {
        const link = new URL(note.frame.url);
        link.searchParams.set('t', String(note.frame.position));
        lines.push(`Frame: ${note.frame.title} — ${link.href}`);
      }
      lines.push('');
    }
  }
  return lines.join('\n');
}
