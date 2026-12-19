const express = require('express');
const ah = require('../utils/asyncHandler');
const router = express.Router({ mergeParams: true });
const { isAuthenticated } = require('../middleware/authMiddleware');
const { requireProjectMember, loadTask, requireTaskVisible, requireNotViewer } = require('../middleware/projectMiddleware');
const {
  getNewTask, createTask, getTask, getEditTask, updateTask,
  duplicateTask, archiveTask, restoreTask, deleteTask, toggleChecklistItem,
  addEvidence, deleteEvidence, togglePin
} = require('../controllers/taskController');
const { exportTasks } = require('../controllers/exportController');
const { getImport, postImportPreview, postImportConfirm } = require('../controllers/planImportController');
const { updateStatus } = require('../controllers/taskWorkflowController');
const { listTasks, bulkUpdateTasks } = require('../controllers/taskListController');
const { addComment, deleteComment } = require('../controllers/commentController');
const { handleUpload, deleteFile } = require('../controllers/fileController');
const { upload } = require('../services/uploadService');

router.use(isAuthenticated, requireProjectMember);

router.get('/', ah(listTasks));
router.post('/bulk', ah(bulkUpdateTasks));
router.get('/export.:format', ah(exportTasks));
router.get('/import', requireNotViewer, ah(getImport));
router.post('/import/preview', requireNotViewer, ah(postImportPreview));
router.post('/import/confirm', requireNotViewer, ah(postImportConfirm));
router.get('/new', requireNotViewer, ah(getNewTask));
router.post('/', requireNotViewer, ah(createTask));
router.get('/:taskId', loadTask, ah(getTask));
router.get('/:taskId/edit', loadTask, requireTaskVisible, ah(getEditTask));
router.post('/:taskId/edit', loadTask, requireTaskVisible, ah(updateTask));
router.post('/:taskId/status', loadTask, requireTaskVisible, ah(updateStatus));
router.post('/:taskId/duplicate', loadTask, requireTaskVisible, requireNotViewer, ah(duplicateTask));
router.post('/:taskId/archive', loadTask, requireTaskVisible, ah(archiveTask));
router.post('/:taskId/restore', loadTask, requireTaskVisible, ah(restoreTask));
router.post('/:taskId/pin', loadTask, requireTaskVisible, ah(togglePin));
router.post('/:taskId/evidence', loadTask, requireTaskVisible, requireNotViewer, ah(addEvidence));
router.post('/:taskId/evidence/:evidenceId/delete', loadTask, requireTaskVisible, requireNotViewer, ah(deleteEvidence));
router.post('/:taskId/delete', loadTask, requireTaskVisible, ah(deleteTask));
router.post('/:taskId/checklist/:index/toggle', loadTask, requireTaskVisible, ah(toggleChecklistItem));

// Comments
router.post('/:taskId/comments', loadTask, requireTaskVisible, requireNotViewer, ah(addComment));
router.post('/:taskId/comments/:commentId/delete', loadTask, requireTaskVisible, ah(deleteComment));

// File uploads
router.post('/:taskId/files', loadTask, requireTaskVisible, requireNotViewer, upload.single('file'), ah(handleUpload));
router.post('/:taskId/files/:fileId/delete', loadTask, requireTaskVisible, ah(deleteFile));

module.exports = router;
