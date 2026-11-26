const crypto = require('crypto');

function generateToken(req) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }
  return req.session.csrfToken;
}

function verifyCsrf(req, res, next) {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) return next();

  // Multipart bodies are parsed later by multer, so upload forms send the
  // token in the query string instead.
  const isMultipart = req.is('multipart/form-data');
  const token = (isMultipart ? req.query._csrf : req.body && req.body._csrf) || req.headers['x-csrf-token'];
  if (!token || token !== req.session.csrfToken) {
    req.session.flash = { error: 'Security token invalid. Please try again.' };
    return res.redirect(req.headers.referer || '/');
  }
  next();
}

module.exports = { generateToken, verifyCsrf };
