const mongoose = require('mongoose');
const crypto = require('crypto');

function formatIST(value) {
  const date = value instanceof Date ? value : new Date(value || Date.now());
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(date);
}

const userSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      unique: true,
      default: () => `USR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    },
    name: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    age: {
      type: Number,
      required: [true, 'Age is required'],
      min: [1, 'Age must be at least 1'],
      max: [120, 'Age cannot exceed 120'],
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      match: [/^[6-9]\d{9}$/, 'Phone number must be a valid 10-digit Indian mobile number'],
    },
    gender: {
      type: String,
      required: [true, 'Gender is required'],
      enum: {
        values: ['Male', 'Female', 'Other'],
        message: 'Gender must be Male, Female, or Other',
      },
    },
    address: {
      type: String,
      required: [true, 'Address is required'],
      trim: true,
      minlength: [5, 'Address must be at least 5 characters'],
      maxlength: [300, 'Address cannot exceed 300 characters'],
    },
    city: {
      type: String,
      required: [true, 'City is required'],
      trim: true,
      minlength: [2, 'City must be at least 2 characters'],
      maxlength: [80, 'City cannot exceed 80 characters'],
    },
    district: {
      type: String,
      required: [true, 'District is required'],
      trim: true,
      minlength: [2, 'District must be at least 2 characters'],
      maxlength: [80, 'District cannot exceed 80 characters'],
    },
    registeredAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    dateTime: {
      type: Number,
      default: () => Date.now(),
    },
    istDateTime: {
      type: String,
      default: function () {
        return formatIST(this.registeredAt || this.dateTime || Date.now());
      },
    },
    orderItems: {
      type: Array,
      default: undefined,
    },
    deliveryStatus: {
      type: String,
      enum: ['Pending', 'Delivered'],
      default: 'Pending',
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    deliveredIst: {
      type: String,
      default: null,
    },
  },
  {
    collection: 'Data',
    timestamps: false,
    versionKey: false,
  }
);

userSchema.pre('save', function (next) {
  if (!this.registeredAt) {
    this.registeredAt = new Date();
  }
  this.dateTime = this.registeredAt.getTime();
  this.istDateTime = formatIST(this.registeredAt);
  next();
});

module.exports = mongoose.model('User', userSchema, 'Data');
module.exports.formatIST = formatIST;
