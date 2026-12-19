const express = require('express');
const ah = require('../utils/asyncHandler');
const router = express.Router();
const { isAuthenticated } = require('../middleware/authMiddleware');
const { getPortfolio } = require('../controllers/planningController');

router.get('/', isAuthenticated, ah(getPortfolio));

module.exports = router;
