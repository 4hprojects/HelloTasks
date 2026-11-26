const express = require('express');
const ah = require('../utils/asyncHandler');
const router = express.Router();
const { isAuthenticated, checkRole } = require('../middleware/authMiddleware');
const { requireProjectMember } = require('../middleware/projectMiddleware');
const { getKanban } = require('../controllers/taskController');
const {
  listProjects, getNewProject, createProject,
  getProject, getEditProject, updateProject, deleteProject, archiveProject,
  addMember, removeMember, inviteMember
} = require('../controllers/projectController');

// super_admin/system_admin are handled by the isSystemAdmin fallback in checkRole.
// project_lead normalises to manager; owner is the new canonical top workspace role.
const canCreate = checkRole('super_admin', 'project_lead', 'owner', 'manager');

router.get('/', isAuthenticated, ah(listProjects));
router.get('/new', isAuthenticated, canCreate, ah(getNewProject));
router.post('/new', isAuthenticated, canCreate, ah(createProject));
router.get('/:id', isAuthenticated, ah(getProject));
router.get('/:id/edit', isAuthenticated, ah(getEditProject));
router.post('/:id/edit', isAuthenticated, ah(updateProject));
router.post('/:id/archive', isAuthenticated, ah(archiveProject));
router.post('/:id/delete', isAuthenticated, ah(deleteProject));
router.post('/:id/members', isAuthenticated, ah(addMember));
router.post('/:id/members/invite', isAuthenticated, ah(inviteMember));
router.post('/:id/members/remove', isAuthenticated, ah(removeMember));
router.get('/:id/kanban', isAuthenticated, requireProjectMember, ah(getKanban));

module.exports = router;
