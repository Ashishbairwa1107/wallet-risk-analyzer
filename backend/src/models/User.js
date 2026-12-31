const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const dashboardLayoutItemSchema = new mongoose.Schema(
  {
    widgetId: {
      type: String,
      required: true,
      trim: true,
    },
    visible: {
      type: Boolean,
      required: true,
      default: true,
    },
    order: {
      type: Number,
      required: true,
      min: 0,
    },
    size: {
      type: String,
      enum: ['small', 'medium', 'large'],
      required: true,
      default: 'small',
    },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      minlength: [2, 'Full name must be at least 2 characters'],
      maxlength: [100, 'Full name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address'],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [8, 'Password must be at least 8 characters'],
      select: false,
    },
    role: {
      type: String,
      enum: ['researcher', 'analyst', 'admin'],
      default: 'researcher',
    },
    tokenVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
    passwordChangedAt: {
      type: Date,
      default: null,
    },
    organization: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    notificationPreferences: {
      analysisCompleted: {
        type: Boolean,
        default: true,
      },
      highRisk: {
        type: Boolean,
        default: true,
      },
      reportGenerated: {
        type: Boolean,
        default: true,
      },
    },
    dashboardPreferences: {
      layout: {
        type: [dashboardLayoutItemSchema],
        default: undefined,
      },
      updatedAt: {
        type: Date,
        default: null,
      },
    },
  },
  {
    timestamps: true,
  }
);

userSchema.pre('save', async function hashPassword(next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = async function comparePassword(candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

userSchema.methods.toSafeObject = function toSafeObject() {
  return {
    id: this._id.toString(),
    fullName: this.fullName,
    email: this.email,
    role: this.role,
    organization: this.organization || undefined,
    notificationPreferences: {
      analysisCompleted: this.notificationPreferences?.analysisCompleted !== false,
      highRisk: this.notificationPreferences?.highRisk !== false,
      reportGenerated: this.notificationPreferences?.reportGenerated !== false,
    },
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

module.exports = mongoose.model('User', userSchema);
