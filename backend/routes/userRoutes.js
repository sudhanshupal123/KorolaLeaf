const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const {
  createUser,
  getAllUsers,
  getUserById,
  exportUsersToExcel,
  updateDeliveryStatus,
} = require('../controllers/userController');

const registrationRateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many registration requests. Please wait a few minutes.',
  },
});

router.post('/', registrationRateLimiter, createUser);
router.get('/export/excel', exportUsersToExcel);
router.get('/', getAllUsers);
router.get('/:id', getUserById);
router.patch('/:id/delivery', updateDeliveryStatus);

module.exports = router;
