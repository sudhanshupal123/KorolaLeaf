const mongoose = require('mongoose');
const XLSX = require('xlsx');
const User = require('../models/User');
const Admin = require('../models/Admin');
const { formatIST } = require('../models/User');
const { getLastDbError } = require('../config/db');

function sanitizeText(value) {
  return String(value ?? '')
    .replace(/[<>]/g, '')
    .trim();
}

function ensureDbConnected(res) {
  if (mongoose.connection.readyState !== 1) {
    const detail = getLastDbError();
    res.status(503).json({
      success: false,
      message: detail
        ? `Database is not connected: ${detail}`
        : 'Database is not connected. Configure a valid MONGODB_URI in .env and restart the server.',
    });
    return false;
  }
  return true;
}

function validateUserPayload(body) {
  const errors = [];

  const name = sanitizeText(body.name || body.fullName);
  const age = Number(body.age);
  const phone = sanitizeText(body.phone).replace(/\D/g, '');
  const gender = sanitizeText(body.gender);
  const city = sanitizeText(body.city);
  const district = sanitizeText(body.district);
  const address = sanitizeText(body.address);

  if (name.length < 2 || name.length > 100) {
    errors.push({ field: 'name', message: 'Full name must be between 2 and 100 characters.' });
  }
  if (!Number.isInteger(age) || age < 1 || age > 120) {
    errors.push({ field: 'age', message: 'Age must be a whole number between 1 and 120.' });
  }
  if (!/^[6-9]\d{9}$/.test(phone)) {
    errors.push({ field: 'phone', message: 'Phone number must be a valid 10-digit Indian mobile number (starting with 6-9).' });
  }
  if (!['Male', 'Female', 'Other'].includes(gender)) {
    errors.push({ field: 'gender', message: 'Gender must be Male, Female, or Other.' });
  }
  if (city.length < 2 || city.length > 80) {
    errors.push({ field: 'city', message: 'City must be between 2 and 80 characters.' });
  }
  if (district.length < 2 || district.length > 80) {
    errors.push({ field: 'district', message: 'District must be between 2 and 80 characters.' });
  }
  if (address.length < 5 || address.length > 300) {
    errors.push({ field: 'address', message: 'Address must be between 5 and 300 characters.' });
  }

  // Server-generated registration timestamp
  const now = new Date();
  const data = {
    name,
    age,
    phone,
    gender,
    city,
    district,
    address,
    registeredAt: now,
    dateTime: now.getTime(),
    istDateTime: formatIST(now),
  };

  if (Array.isArray(body.orderItems) && body.orderItems.length > 0) {
    data.orderItems = body.orderItems;
  }

  return { errors, data };
}

async function createUser(req, res) {
  if (!ensureDbConnected(res)) return;
  try {
    const { errors, data } = validateUserPayload(req.body || {});
    if (errors.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed.',
        errors,
      });
    }

    const user = await User.create(data);
    return res.status(201).json({
      success: true,
      message: 'User registered successfully.',
      user,
    });
  } catch (err) {
    console.error('[createUser]', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to save user registration.',
    });
  }
}

async function getAllUsers(req, res) {
  if (!ensureDbConnected(res)) return;
  try {
    const filter = {};
    const { gender, search } = req.query;

    if (gender && ['Male', 'Female', 'Other'].includes(gender)) {
      filter.gender = gender;
    }

    if (search && String(search).trim()) {
      const regex = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: regex }, { phone: regex }, { istDateTime: regex }];
    }

    const users = await User.find(filter).sort({ registeredAt: -1, dateTime: -1 }).lean();
    return res.status(200).json({
      success: true,
      count: users.length,
      users,
    });
  } catch (err) {
    console.error('[getAllUsers]', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve users.',
    });
  }
}

async function getUserById(req, res) {
  if (!ensureDbConnected(res)) return;
  try {
    const { id } = req.params;
    const query = mongoose.Types.ObjectId.isValid(id) ? { _id: id } : { userId: id };
    const user = await User.findOne(query).lean();

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    return res.status(200).json({
      success: true,
      user,
    });
  } catch (err) {
    console.error('[getUserById]', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch user details.',
    });
  }
}

async function exportUsersToExcel(req, res) {
  if (!ensureDbConnected(res)) return;
  try {
    const users = await User.find({}).sort({ registeredAt: -1, dateTime: -1 }).lean();

    const rows = users.map((u) => ({
      ID: u.userId || String(u._id),
      Name: u.name,
      Age: u.age,
      Gender: u.gender,
      Phone: u.phone,
      City: u.city,
      District: u.district,
      Address: u.address,
      'Registration Date and Time': u.istDateTime || formatIST(u.registeredAt || u.dateTime),
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows, {
      header: [
        'ID',
        'Name',
        'Age',
        'Gender',
        'Phone',
        'City',
        'District',
        'Address',
        'Registration Date and Time',
      ],
    });

    worksheet['!cols'] = [
      { wch: 16 },
      { wch: 24 },
      { wch: 8 },
      { wch: 10 },
      { wch: 15 },
      { wch: 18 },
      { wch: 18 },
      { wch: 36 },
      { wch: 26 },
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Registered Users');

    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="users.xlsx"');
    return res.status(200).send(buffer);
  } catch (err) {
    console.error('[exportUsersToExcel]', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to export users to Excel.',
    });
  }
}

async function updateDeliveryStatus(req, res) {
  if (!ensureDbConnected(res)) return;
  try {
    const { id } = req.params;
    const status = req.body && req.body.deliveryStatus === 'Pending' ? 'Pending' : 'Delivered';

    if (status === 'Pending') {
      const adminPassword = String((req.body && req.body.adminPassword) || '');
      if (!adminPassword) {
        return res.status(401).json({
          success: false,
          message: 'Admin password is required to mark an order back to Pending.',
        });
      }

      const envPass = process.env.ADMIN_PASSWORD || '';
      let passwordValid = Boolean(envPass) && adminPassword === envPass;
      if (!passwordValid && req.admin && req.admin.id) {
        const admin = await Admin.findById(req.admin.id);
        if (admin) {
          passwordValid = await admin.comparePassword(adminPassword);
        }
      }

      if (!passwordValid) {
        return res.status(401).json({
          success: false,
          message: 'Incorrect admin password.',
        });
      }
    }

    const query = mongoose.Types.ObjectId.isValid(id) ? { _id: id } : { userId: id };

    const update =
      status === 'Delivered'
        ? { deliveryStatus: 'Delivered', deliveredAt: new Date(), deliveredIst: formatIST(new Date()) }
        : { deliveryStatus: 'Pending', deliveredAt: null, deliveredIst: null };

    const user = await User.findOneAndUpdate(query, { $set: update }, { new: true }).lean();
    if (!user) {
      return res.status(404).json({ success: false, message: 'Order/User not found.' });
    }

    return res.status(200).json({
      success: true,
      message: `Marked as ${status}.`,
      user,
    });
  } catch (err) {
    console.error('[updateDeliveryStatus]', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to update delivery status.',
    });
  }
}

module.exports = {
  createUser,
  getAllUsers,
  getUserById,
  exportUsersToExcel,
  updateDeliveryStatus,
};
