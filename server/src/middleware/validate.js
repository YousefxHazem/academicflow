const { validationResult } = require('express-validator');
const HttpError = require('../utils/httpError');

module.exports = function validate(req, _res, next) {
  const result = validationResult(req);
  if (!result.isEmpty()) return next(new HttpError(400, 'Validation failed', result.array()));
  next();
};
