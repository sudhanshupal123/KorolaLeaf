const express = require('express');
const router = express.Router();
const {
  loginAdmin,
  verifyAdminOtp,
  logoutAdmin,
  getAdminProfile,
} = require('../controllers/adminController');
const { requireAdminAuth, authRateLimiter, otpRateLimiter } = require('../middleware/authMiddleware');

router.post('/login', authRateLimiter, loginAdmin);
router.post('/verify-otp', otpRateLimiter, verifyAdminOtp);
router.post('/logout', logoutAdmin);
router.get('/me', requireAdminAuth, getAdminProfile);

module.exports = router;
