const Notification = require('../models/Notification');
const { NOTIFICATION_TYPES } = require('../models/Notification');
const User = require('../models/User');
const { AppError } = require('../middleware/errorMiddleware');
const { isValidObjectId } = require('../utils/validators');
const { normalizePreferences } = require('../services/notificationService');

function formatNotification(doc) {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    type: doc.type,
    title: doc.title,
    message: doc.message,
    walletAddress: doc.walletAddress || undefined,
    blockchain: doc.blockchain || undefined,
    analysisId: doc.analysisId ? doc.analysisId.toString() : undefined,
    contractAddress: doc.contractAddress || undefined,
    contractAnalysisId: doc.contractAnalysisId ? doc.contractAnalysisId.toString() : undefined,
    reportId: doc.reportId ? doc.reportId.toString() : undefined,
    caseId: doc.caseId || undefined,
    investigationCaseId: doc.investigationCaseId ? doc.investigationCaseId.toString() : undefined,
    relationshipAnalysisId: doc.relationshipAnalysisId
      ? doc.relationshipAnalysisId.toString()
      : undefined,
    metadata: doc.metadata || {},
    isRead: Boolean(doc.isRead),
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
  };
}

/**
 * GET /api/notifications
 * List authenticated user's notifications with pagination and filtering by read status and type.
 */
async function listNotifications(req, res, next) {
  try {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 100);

    const statusParam = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
    const isReadParam = typeof req.query.isRead === 'string' ? req.query.isRead.trim().toLowerCase() : '';
    const typeParam = typeof req.query.type === 'string' ? req.query.type.trim().toLowerCase() : '';

    const query = { userId: req.user._id };

    if (statusParam === 'unread' || isReadParam === 'false') {
      query.isRead = false;
    } else if (statusParam === 'read' || isReadParam === 'true') {
      query.isRead = true;
    }

    if (typeParam && typeParam !== 'all' && NOTIFICATION_TYPES.includes(typeParam)) {
      query.type = typeParam;
    }

    const [total, unreadCount, docs] = await Promise.all([
      Notification.countDocuments(query),
      Notification.countDocuments({ userId: req.user._id, isRead: false }),
      Notification.find(query)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));

    return res.status(200).json({
      success: true,
      total,
      unreadCount,
      page,
      limit,
      totalPages,
      hasMore: page * limit < total,
      notifications: docs.map(formatNotification),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/notifications/unread-count
 * Return actual unread notification count for the authenticated user.
 */
async function getUnreadCount(req, res, next) {
  try {
    const unreadCount = await Notification.countDocuments({
      userId: req.user._id,
      isRead: false,
    });

    return res.status(200).json({
      success: true,
      unreadCount,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PATCH /api/notifications/:id/read
 * Mark an individual owned notification as read.
 */
async function markAsRead(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return next(new AppError('Invalid notification ID format.', 400));
    }

    const notification = await Notification.findById(id);
    if (!notification) {
      return next(new AppError('Notification not found.', 404));
    }

    if (notification.userId.toString() !== req.user._id.toString()) {
      return next(new AppError('You do not have permission to modify this notification.', 403));
    }

    if (!notification.isRead) {
      notification.isRead = true;
      await notification.save();
    }

    const unreadCount = await Notification.countDocuments({
      userId: req.user._id,
      isRead: false,
    });

    return res.status(200).json({
      success: true,
      notification: formatNotification(notification),
      unreadCount,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PATCH /api/notifications/mark-all-read
 * Mark all notifications belonging to the authenticated user as read.
 */
async function markAllAsRead(req, res, next) {
  try {
    const result = await Notification.updateMany(
      { userId: req.user._id, isRead: false },
      { $set: { isRead: true } }
    );

    return res.status(200).json({
      success: true,
      modifiedCount: result.modifiedCount || 0,
      unreadCount: 0,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/notifications/:id
 * Delete an individual owned notification.
 */
async function deleteNotification(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return next(new AppError('Invalid notification ID format.', 400));
    }

    const notification = await Notification.findById(id);
    if (!notification) {
      return next(new AppError('Notification not found.', 404));
    }

    if (notification.userId.toString() !== req.user._id.toString()) {
      return next(new AppError('You do not have permission to delete this notification.', 403));
    }

    await Notification.deleteOne({ _id: notification._id });

    const unreadCount = await Notification.countDocuments({
      userId: req.user._id,
      isRead: false,
    });

    return res.status(200).json({
      success: true,
      message: 'Notification deleted.',
      id,
      unreadCount,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/notifications
 * Clear all notifications belonging to the authenticated user.
 */
async function clearAllNotifications(req, res, next) {
  try {
    const result = await Notification.deleteMany({ userId: req.user._id });

    return res.status(200).json({
      success: true,
      message: 'All notifications cleared.',
      deletedCount: result.deletedCount || 0,
      unreadCount: 0,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/notifications/preferences
 * Return the authenticated user's persisted notification preferences.
 */
async function getPreferences(req, res, next) {
  try {
    const user = await User.findById(req.user._id).select('notificationPreferences').lean();
    if (!user) {
      return next(new AppError('User not found.', 404));
    }

    return res.status(200).json({
      success: true,
      preferences: normalizePreferences(user.notificationPreferences || {}),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PUT/PATCH /api/notifications/preferences
 * Update the authenticated user's notification category preferences.
 */
async function updatePreferences(req, res, next) {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return next(new AppError('User not found.', 404));
    }

    const current = normalizePreferences(user.notificationPreferences || {});
    const nextPrefs = {
      analysisCompleted:
        typeof req.body.analysisCompleted === 'boolean'
          ? req.body.analysisCompleted
          : current.analysisCompleted,
      highRisk:
        typeof req.body.highRisk === 'boolean' ? req.body.highRisk : current.highRisk,
      reportGenerated:
        typeof req.body.reportGenerated === 'boolean'
          ? req.body.reportGenerated
          : current.reportGenerated,
    };

    user.notificationPreferences = nextPrefs;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Notification preferences updated.',
      preferences: normalizePreferences(user.notificationPreferences),
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  clearAllNotifications,
  getPreferences,
  updatePreferences,
};
