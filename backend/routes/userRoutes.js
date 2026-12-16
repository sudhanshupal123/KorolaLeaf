const express = require('express');
const router = express.Router();
const {
  createUser,
  getAllUsers,
  getUserById,
  exportUsersToExcel,
  updateDeliveryStatus,
} = require('../controllers/userController');
const {
  requireAdminAuth,
  registrationRateLimiter,
} = require('../middleware/authMiddleware');

router.post('/', registrationRateLimiter, createUser);
router.get('/export/excel', requireAdminAuth, exportUsersToExcel);
router.get('/', requireAdminAuth, getAllUsers);
router.get('/:id', requireAdminAuth, getUserById);
router.patch('/:id/delivery', requireAdminAuth, updateDeliveryStatus);

module.exports = router;
