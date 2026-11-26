/**
 * Resolve the visitor-facing protocol behind Cloudflare + HelloDeploy Nginx.
 *
 * HelloDeploy's per-project Nginx sets `X-Forwarded-Proto: $scheme`, which is
 * always `http` because Cloudflare talks to Nginx over HTTP. The real scheme is
 * only available in Cloudflare's `CF-Visitor: {"scheme":"https"}` header.
 *
 * - Copies the CF-Visitor scheme into X-Forwarded-Proto so `req.secure` is
 *   correct and express-session can set the Secure cookie.
 * - In production, redirects to HTTPS only when Cloudflare reports `http`.
 *   Requests with no CF-Visitor header (health checks, local) pass through.
 */
function readCfScheme(req) {
  const raw = req.headers['cf-visitor'];
  if (!raw) return null;
  try {
    const scheme = JSON.parse(raw).scheme;
    return scheme === 'https' || scheme === 'http' ? scheme : null;
  } catch {
    return null;
  }
}

function forwardedProto({ production = process.env.APP_ENV === 'production' } = {}) {
  return (req, res, next) => {
    const scheme = readCfScheme(req);
    if (!scheme) return next();

    req.headers['x-forwarded-proto'] = scheme;

    if (production && scheme === 'http') {
      return res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
    }
    next();
  };
}

module.exports = { forwardedProto, readCfScheme };
