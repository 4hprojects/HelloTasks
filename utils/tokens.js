const crypto = require('crypto');

/** SHA-256 hex digest of a one-time token. Only the digest is stored. */
function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

/** New random one-time token: `token` goes in the emailed link, `hash` in the database. */
function createToken() {
  const token = crypto.randomBytes(32).toString('hex');
  return { token, hash: hashToken(token) };
}

module.exports = { hashToken, createToken };
