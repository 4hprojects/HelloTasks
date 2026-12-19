const express = require('express');
const ah = require('../utils/asyncHandler');
const router = express.Router();
const { isAuthenticated } = require('../middleware/authMiddleware');
const { listNotifications, markRead, markAllRead, getPreferences, postPreferences } = require('../controllers/notificationController');

router.get('/', isAuthenticated, ah(listNotifications));
router.get('/preferences', isAuthenticated, ah(getPreferences));
router.post('/preferences', isAuthenticated, ah(postPreferences));
router.post('/:id/read', isAuthenticated, ah(markRead));
router.post('/read-all', isAuthenticated, ah(markAllRead));

module.exports = router;
