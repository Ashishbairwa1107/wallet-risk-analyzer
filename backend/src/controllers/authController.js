const User = require('../models/User');
const {
  generateToken,
  verifyToken,
  attachAuthCookie,
  clearAuthCookie,
} = require('../utils/generateToken');
const { extractToken } = require('../middleware/authMiddleware');
const { AppError } = require('../middleware/errorMiddleware');

async function register(req, res, next) {
  try {
    const { fullName, email, password, organization } = req.body;
    const normalizedEmail = email.trim().toLowerCase();

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return next(new AppError('An account with this email already exists.', 409));
    }

    const user = await User.create({
      fullName: fullName.trim(),
      email: normalizedEmail,
      password,
      organization: organization ? String(organization).trim() : '',
    });

    const token = generateToken(user._id, { tokenVersion: user.tokenVersion || 0 });
    attachAuthCookie(res, token);

    return res.status(201).json({
      success: true,
      token,
      user: user.toSafeObject(),
    });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const { email, password, rememberMe } = req.body;
    const normalizedEmail = email.trim().toLowerCase();

    const user = await User.findOne({ email: normalizedEmail }).select('+password');
    if (!user) {
      return next(new AppError('Invalid email or password.', 401));
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return next(new AppError('Invalid email or password.', 401));
    }

    const token = generateToken(user._id, {
      rememberMe: Boolean(rememberMe),
      tokenVersion: user.tokenVersion || 0,
    });
    attachAuthCookie(res, token, Boolean(rememberMe));

    return res.status(200).json({
      success: true,
      token,
      user: user.toSafeObject(),
    });
  } catch (err) {
    return next(err);
  }
}

async function getMe(req, res) {
  return res.status(200).json({
    success: true,
    user: req.user.toSafeObject(),
  });
}

async function logout(req, res, next) {
  try {
    const token = extractToken(req);
    if (token) {
      try {
        const decoded = verifyToken(token);
        if (decoded?.id) {
          await User.updateOne({ _id: decoded.id }, { $inc: { tokenVersion: 1 } });
        }
      } catch {
        // Token already invalid/expired; still clear cookie cleanly
      }
    }
    clearAuthCookie(res);
    return res.status(200).json({
      success: true,
      message: 'Logged out successfully.',
    });
  } catch (err) {
    return next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;

    const user = await User.findById(req.user._id).select('+password');
    if (!user) {
      return next(new AppError('User not found.', 404));
    }

    const matches = await user.comparePassword(currentPassword);
    if (!matches) {
      return next(new AppError('Current password is incorrect.', 401));
    }

    user.password = newPassword;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    user.passwordChangedAt = new Date();
    await user.save();

    // Rotate session token so all previously issued tokens are revoked
    const freshToken = generateToken(user._id, { tokenVersion: user.tokenVersion });
    attachAuthCookie(res, freshToken);

    return res.status(200).json({
      success: true,
      message: 'Password updated successfully.',
      token: freshToken,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  register,
  login,
  getMe,
  logout,
  changePassword,
};
