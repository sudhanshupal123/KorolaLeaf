const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const Admin = require('../models/Admin');
const { getJwtSecret } = require('../middleware/authMiddleware');

const ALLOWED_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'sudhanshupal.9654@gmail.com').toLowerCase();
const DEFAULT_ADMIN_NAME = (process.env.ADMIN_NAME || 'Sudhanshu Pal').trim();
const MAX_OTP_ATTEMPTS = 5;

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function ensureDbConnected(res) {
  if (mongoose.connection.readyState !== 1) {
    res.status(503).json({
      success: false,
      message: 'Database is not connected. Configure a valid MONGODB_URI in .env and restart the server.',
    });
    return false;
  }
  return true;
}

async function ensureDefaultAdmin() {
  const count = await Admin.collection.countDocuments();
  if (count > 0) {
    return;
  }
  const initialPassword = process.env.ADMIN_PASSWORD || 'Admin@123456';
  await Admin.create({
    name: DEFAULT_ADMIN_NAME,
    email: ALLOWED_ADMIN_EMAIL,
    password: initialPassword,
  });
  console.log(`[Auth] Seeded default admin account in BooksData/Admin: ${DEFAULT_ADMIN_NAME} (${ALLOWED_ADMIN_EMAIL})`);
}

function createMailTransporter() {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass || pass === 'your_16_char_gmail_app_password') {
    return null;
  }

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: false,
    auth: { user, pass },
  });
}

async function loginAdmin(req, res) {
  if (!ensureDbConnected(res)) return;
  try {
    const identifier = String((req.body && (req.body.email || req.body.name)) || '').trim();
    const password = String((req.body && req.body.password) || '');

    if (!identifier || !password) {
      return res.status(400).json({
        success: false,
        message: 'Admin name/email and password are required.',
      });
    }

    const envEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const envName = (process.env.ADMIN_NAME || DEFAULT_ADMIN_NAME).trim().toLowerCase();
    const envPass = process.env.ADMIN_PASSWORD || '';

    const matchesEnvCreds =
      Boolean(envPass) &&
      password === envPass &&
      (identifier.toLowerCase() === envEmail || identifier.toLowerCase() === envName);

    let admin = await Admin.findOne({
      $or: [
        { email: identifier.toLowerCase() },
        { name: new RegExp(`^${escapeRegex(identifier)}$`, 'i') },
      ],
    });

    let isPasswordValid = admin ? await admin.comparePassword(password) : false;

    if (!isPasswordValid && matchesEnvCreds) {
      if (!admin) {
        admin = await Admin.create({
          name: process.env.ADMIN_NAME || DEFAULT_ADMIN_NAME,
          email: envEmail || ALLOWED_ADMIN_EMAIL,
          password: envPass,
        });
      }
      isPasswordValid = true;
    }

    if (!admin || !isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid admin name/email or password.',
      });
    }

    const transporter = createMailTransporter();
    const adminEmailOrName = admin.email || admin.name;
    if (!transporter) {
      // When Gmail SMTP_PASS is not configured, issue session after password verification against BooksData/Admin
      const token = jwt.sign(
        { id: admin._id, name: admin.name, email: adminEmailOrName },
        getJwtSecret(),
        { expiresIn: process.env.JWT_EXPIRES_IN || '12h' }
      );

      res.cookie('admin_token', token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 12 * 60 * 60 * 1000,
      });

      return res.status(200).json({
        success: true,
        directLogin: true,
        message: 'Admin authenticated via BooksData/Admin. Opening dashboard...',
        token,
        admin: { name: admin.name, email: adminEmailOrName },
      });
    }

    const otpCode = String(crypto.randomInt(1000, 10000));
    const salt = await bcrypt.genSalt(10);
    admin.otpHash = await bcrypt.hash(otpCode, salt);
    admin.otpExpiresAt = new Date(Date.now() + 5 * 60 * 1000);
    admin.otpAttempts = 0;
    await admin.save();

    await transporter.sendMail({
      from: `"Books User System" <${process.env.SMTP_USER}>`,
      to: admin.email,
      subject: 'Admin Login 4-Digit Verification Code',
      text: `Your 4-digit admin verification code is: ${otpCode}\nThis code expires in 5 minutes.`,
      html: `
        <div style="font-family:Segoe UI,sans-serif;padding:16px;">
          <h2>Admin Login Verification</h2>
          <p>Use the following 4-digit code to complete your login:</p>
          <p style="font-size:28px;font-weight:700;letter-spacing:6px;color:#2563eb;">${otpCode}</p>
          <p style="color:#64748b;font-size:13px;">This code expires in 5 minutes.</p>
        </div>
      `,
    });

    return res.status(200).json({
      success: true,
      requiresOtp: true,
      email: admin.email,
      message: `A 4-digit verification code has been sent to ${admin.email}.`,
    });
  } catch (err) {
    console.error('[loginAdmin]', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to initiate admin login.',
    });
  }
}

async function verifyAdminOtp(req, res) {
  if (!ensureDbConnected(res)) return;
  try {
    const email = String((req.body && req.body.email) || '').trim().toLowerCase();
    const code = String((req.body && req.body.code) || '').trim();

    if (!email || !/^\d{4}$/.test(code)) {
      return res.status(400).json({
        success: false,
        message: 'Valid email and 4-digit verification code are required.',
      });
    }

    const admin = await Admin.findOne({ email });
    if (!admin || !admin.otpHash || !admin.otpExpiresAt) {
      return res.status(400).json({
        success: false,
        message: 'No active verification code found. Please log in again.',
      });
    }

    if (admin.otpExpiresAt.getTime() < Date.now()) {
      admin.otpHash = null;
      admin.otpExpiresAt = null;
      admin.otpAttempts = 0;
      await admin.save();
      return res.status(401).json({
        success: false,
        message: 'Verification code has expired. Please request a new code.',
      });
    }

    if ((admin.otpAttempts || 0) >= MAX_OTP_ATTEMPTS) {
      admin.otpHash = null;
      admin.otpExpiresAt = null;
      admin.otpAttempts = 0;
      await admin.save();
      return res.status(429).json({
        success: false,
        message: 'Too many invalid verification attempts. Please log in again for a new code.',
      });
    }

    const isOtpValid = await bcrypt.compare(code, admin.otpHash);
    if (!isOtpValid) {
      admin.otpAttempts = (admin.otpAttempts || 0) + 1;
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - admin.otpAttempts);
      if (remaining === 0) {
        admin.otpHash = null;
        admin.otpExpiresAt = null;
        admin.otpAttempts = 0;
      }
      await admin.save();
      return res.status(401).json({
        success: false,
        message:
          remaining > 0
            ? `Incorrect 4-digit verification code. ${remaining} attempt(s) remaining.`
            : 'Too many invalid verification attempts. Please log in again for a new code.',
      });
    }

    admin.otpHash = null;
    admin.otpExpiresAt = null;
    admin.otpAttempts = 0;
    await admin.save();

    const token = jwt.sign(
      { id: admin._id, email: admin.email },
      getJwtSecret(),
      { expiresIn: process.env.JWT_EXPIRES_IN || '12h' }
    );

    res.cookie('admin_token', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 12 * 60 * 60 * 1000,
    });

    return res.status(200).json({
      success: true,
      message: 'Admin login verified.',
      token,
      admin: { email: admin.email },
    });
  } catch (err) {
    console.error('[verifyAdminOtp]', err);
    return res.status(500).json({
      success: false,
      message: 'OTP verification failed.',
    });
  }
}

function logoutAdmin(req, res) {
  res.clearCookie('admin_token', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
  return res.status(200).json({
    success: true,
    message: 'Logged out successfully.',
  });
}

function getAdminProfile(req, res) {
  return res.status(200).json({
    success: true,
    authenticated: true,
    admin: req.admin,
  });
}

module.exports = {
  ensureDefaultAdmin,
  loginAdmin,
  verifyAdminOtp,
  logoutAdmin,
  getAdminProfile,
};
