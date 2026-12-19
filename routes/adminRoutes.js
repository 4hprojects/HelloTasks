const express = require('express');
const ah = require('../utils/asyncHandler');
const router = express.Router();
const { isAuthenticated, checkRole } = require('../middleware/authMiddleware');
const { getSettings, postSettings, getWeeklyReportPreview, sendWeeklyReport, getOperations } = require('../controllers/adminController');

// super_admin normalises to system_admin; isSystemAdmin fallback also covers both.
const adminOnly = checkRole('super_admin', 'system_admin');
const reportAccess = checkRole('super_admin', 'system_admin', 'project_lead', 'owner', 'manager');

router.get('/settings', isAuthenticated, adminOnly, ah(getSettings));
router.post('/settings', isAuthenticated, adminOnly, ah(postSettings));
router.get('/weekly-report/preview', isAuthenticated, reportAccess, ah(getWeeklyReportPreview));
router.post('/weekly-report', isAuthenticated, adminOnly, ah(sendWeeklyReport));
router.get('/operations', isAuthenticated, adminOnly, ah(getOperations));

module.exports = router;
