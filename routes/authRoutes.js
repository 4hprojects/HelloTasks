const express = require('express');
const ah = require('../utils/asyncHandler');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const AppSetting = require('../models/AppSetting');
const {
  getRegister, postRegister,
  getLogin, postLogin, logout,
  getForgotPassword, postForgotPassword,
  getResetPassword, postResetPassword,
  getAcceptInvite, postAcceptInvite
} = require('../controllers/authController');

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many attempts — please try again in 15 minutes.',
  standardHeaders: true,
  legacyHeaders: false
});

const conditionalAuthLimit = ah(async function conditionalAuthLimit(req, res, next) {
  // Fails closed: limiting stays on unless an admin explicitly switched it off.
  const settings = await AppSetting.findById('app').lean();
  if (settings && settings.authRateLimitEnabled === false) return next();
  return authLimiter(req, res, next);
});

router.get('/register', ah(getRegister));
router.post('/register', conditionalAuthLimit, ah(postRegister));
router.get('/login', ah(getLogin));
router.post('/login', conditionalAuthLimit, ah(postLogin));
router.post('/logout', ah(logout));
// Old bookmarked links: logging out requires a POST with a CSRF token.
router.get('/logout', (req, res) => res.redirect(req.user ? '/dashboard' : '/login'));
router.get('/forgot-password', ah(getForgotPassword));
router.post('/forgot-password', conditionalAuthLimit, ah(postForgotPassword));
router.get('/reset-password/:token', ah(getResetPassword));
router.post('/reset-password/:token', conditionalAuthLimit, ah(postResetPassword));
router.get('/accept-invite/:token', ah(getAcceptInvite));
router.post('/accept-invite/:token', conditionalAuthLimit, ah(postAcceptInvite));

module.exports = router;
