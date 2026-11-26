const express = require('express');
const ah = require('../utils/asyncHandler');
const router = express.Router();
const { isAuthenticated, checkRole } = require('../middleware/authMiddleware');
const { listUsers, getUser, updateUser, getInviteUser, postInviteUser } = require('../controllers/userController');

const adminOnly = checkRole('super_admin');

router.get('/', isAuthenticated, adminOnly, ah(listUsers));
router.get('/invite', isAuthenticated, adminOnly, ah(getInviteUser));
router.post('/invite', isAuthenticated, adminOnly, ah(postInviteUser));
router.get('/:id', isAuthenticated, adminOnly, ah(getUser));
router.post('/:id', isAuthenticated, adminOnly, ah(updateUser));

module.exports = router;
