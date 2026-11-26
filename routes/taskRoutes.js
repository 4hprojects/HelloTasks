const express = require('express');
const ah = require('../utils/asyncHandler');
const router = express.Router({ mergeParams: true });
const { isAuthenticated } = require('../middleware/authMiddleware');
const { requireProjectMember, loadTask, requireTaskVisible, requireNotViewer } = require('../middleware/projectMiddleware');
const {
  getNewTask, createTask, getTask, getEditTask, updateTask,
  updateStatus, duplicateTask, archiveTask, deleteTask, toggleChecklistItem, listTasks, bulkUpdateTasks
} = require('../controllers/taskController');
const { addComment, deleteComment } = require('../controllers/commentController');
const { handleUpload, deleteFile } = require('../controllers/fileController');
const { upload } = require('../services/uploadService');

router.use(isAuthenticated, requireProjectMember);

router.get('/', ah(listTasks));
router.post('/bulk', ah(bulkUpdateTasks));
router.get('/new', requireNotViewer, ah(getNewTask));
router.post('/', requireNotViewer, ah(createTask));
router.get('/:taskId', loadTask, ah(getTask));
router.get('/:taskId/edit', loadTask, requireTaskVisible, ah(getEditTask));
router.post('/:taskId/edit', loadTask, requireTaskVisible, ah(updateTask));
router.post('/:taskId/status', loadTask, requireTaskVisible, ah(updateStatus));
router.post('/:taskId/duplicate', loadTask, requireTaskVisible, requireNotViewer, ah(duplicateTask));
router.post('/:taskId/archive', loadTask, requireTaskVisible, ah(archiveTask));
router.post('/:taskId/delete', loadTask, requireTaskVisible, ah(deleteTask));
router.post('/:taskId/checklist/:index/toggle', loadTask, requireTaskVisible, ah(toggleChecklistItem));

// Comments
router.post('/:taskId/comments', loadTask, requireTaskVisible, requireNotViewer, ah(addComment));
router.post('/:taskId/comments/:commentId/delete', loadTask, requireTaskVisible, ah(deleteComment));

// File uploads
router.post('/:taskId/files', loadTask, requireTaskVisible, requireNotViewer, upload.single('file'), ah(handleUpload));
router.post('/:taskId/files/:fileId/delete', loadTask, requireTaskVisible, ah(deleteFile));

module.exports = router;
