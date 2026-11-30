export function normalizeTag(value) {
  if (typeof value !== 'string') throw new TypeError('Tags must be text');
  const tag = value.trim().toLowerCase().replace(/^#/, '');
  if (!/^[a-z0-9][a-z0-9-]{0,23}$/.test(tag)) {
    throw new TypeError('Use 1–24 letters, numbers or hyphens per tag');
  }
  return tag;
}
export function normalizeTags(value) {
  if (!Array.isArray(value) || value.length > 6) throw new TypeError('Provide up to six tags');
  return [...new Set(value.map(normalizeTag))];
}
