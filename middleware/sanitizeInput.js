/**
 * Strip MongoDB operator keys from request input.
 *
 * `express.urlencoded({ extended: true })` and `express.json()` turn
 * `email[$ne]=x` into `{ email: { $ne: 'x' } }`. Passed straight into a
 * Mongoose filter, that becomes a query operator. Removing keys that start
 * with `$` or contain `.` makes such input inert.
 */
function isUnsafeKey(key) {
  return key.startsWith('$') || key.includes('.');
}

function clean(value, depth = 0) {
  if (depth > 20 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    value.forEach((item, i) => { value[i] = clean(item, depth + 1); });
    return value;
  }
  for (const key of Object.keys(value)) {
    if (isUnsafeKey(key)) delete value[key];
    else value[key] = clean(value[key], depth + 1);
  }
  return value;
}

function sanitizeInput(req, res, next) {
  if (req.body) clean(req.body);
  if (req.query) clean(req.query);
  if (req.params) clean(req.params);
  next();
}

module.exports = { sanitizeInput, clean };
