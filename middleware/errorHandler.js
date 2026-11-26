/**
 * Final error handler.
 * - Malformed ObjectIds (Mongoose CastError / BSONError) → 404.
 * - Multer upload limit errors → flash message and redirect back.
 * - Anything else → 500, logged with the request id.
 */
function isBadIdError(err) {
  return err && (err.name === 'CastError' || err.name === 'BSONError');
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (isBadIdError(err)) {
    return res.status(404).render('errors/404', { title: '404 Not Found' });
  }

  if (err && err.name === 'MulterError') {
    const message = err.code === 'LIMIT_FILE_SIZE'
      ? 'File too large. Images must be under 5 MB and documents under 10 MB.'
      : 'Upload failed. Please try again.';
    if (req.session) req.session.flash = { error: message };
    return res.redirect(req.get('Referer') || '/');
  }

  if (err && err.message === 'File type not allowed') {
    if (req.session) req.session.flash = { error: 'File type not allowed.' };
    return res.redirect(req.get('Referer') || '/');
  }

  console.error(`[${req.id || '-'}]`, err && err.stack ? err.stack : err);
  res.status(500).render('errors/500', { title: '500 Server Error' });
}

module.exports = { errorHandler, isBadIdError };
