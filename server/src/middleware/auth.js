const jwt = require('jsonwebtoken');
const { User } = require('../models');
const HttpError = require('../utils/httpError');

// NFR-02: every protected route needs a valid JWT in the Authorization header.
async function requireAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new HttpError(401, 'Missing token');
    let payload;
    try {
      payload = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      throw new HttpError(401, 'Invalid or expired token');
    }
    const user = await User.findById(payload.sub);
    if (!user) throw new HttpError(401, 'User no longer exists');
    req.user = user;
    next();
  } catch (e) {
    next(e);
  }
}

// NFR-03: server-side role-based access control.
const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new HttpError(403, 'You do not have permission for this action'));
  }
  next();
};

function signToken(user) {
  return jwt.sign({ sub: String(user._id), role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '24h',
  });
}

module.exports = { requireAuth, requireRole, signToken };
