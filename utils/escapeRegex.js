/**
 * Build a safe, case-insensitive "contains" regex filter from user input.
 * Escapes regex metacharacters (no regex injection or catastrophic
 * backtracking) and caps the length.
 */
const MAX_SEARCH_LENGTH = 100;

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsFilter(value) {
  const text = String(value || '').trim().slice(0, MAX_SEARCH_LENGTH);
  if (!text) return null;
  return { $regex: escapeRegex(text), $options: 'i' };
}

module.exports = { escapeRegex, containsFilter, MAX_SEARCH_LENGTH };
