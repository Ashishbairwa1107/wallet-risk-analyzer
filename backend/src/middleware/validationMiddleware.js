const { validationResult } = require('express-validator');
const { AppError } = require('./errorMiddleware');

function validateRequest(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const formatted = errors.array().map((e) => ({
      field: e.path || e.param,
      message: e.msg,
    }));
    const firstMsg = formatted[0]?.message || 'Invalid request input.';
    return next(new AppError(firstMsg, 400, formatted));
  }
  return next();
}

module.exports = {
  validateRequest,
};
