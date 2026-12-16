const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');

function getJwtSecret() {
  return process.env.JWT_SECRET || 'dev_fallback_secret_change_in_env';
}

function requireAdminAuth(req, res, next) {
  const cookieToken = req.cookies ? req.cookies.admin_token : null;
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const token = cookieToken || bearerToken;

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required. Please log in as admin.',
    });
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret());
    req.admin = {
      id: decoded.id,
      email: decoded.email,
    };
    return next();
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Session expired or invalid. Please log in again.',
    });
  }
}

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many login attempts. Please try again after 15 minutes.',
  },
});

const otpRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many OTP verification attempts. Please wait 15 minutes.',
  },
});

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

module.exports = {
  requireAdminAuth,
  authRateLimiter,
  otpRateLimiter,
  registrationRateLimiter,
  getJwtSecret,
};
