/**
 * Express 4 does not catch rejected promises from async handlers; an uncaught
 * rejection terminates the Node process. Wrap async handlers so errors reach
 * the error-handling middleware instead.
 */
function asyncHandler(fn) {
  return function asyncHandlerWrapper(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

module.exports = asyncHandler;
