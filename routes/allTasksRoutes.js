const express = require('express');
const ah = require('../utils/asyncHandler');
const router = express.Router();
const { isAuthenticated } = require('../middleware/authMiddleware');
const { listAllTasks, getMyTasks } = require('../controllers/taskListController');

router.get('/my-tasks', isAuthenticated, ah(getMyTasks));
router.get('/', isAuthenticated, ah(listAllTasks));

module.exports = router;
