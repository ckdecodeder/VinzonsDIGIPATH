const jwt = require('jsonwebtoken');
const { randomUUID } = require('node:crypto');
const { User, _sequelizeModels: { LoginSessionModel } } = require('../models');

const getJwtSecret = () => {
  return process.env.JWT_SECRET || 'dev-only-change-this-secret';
};

const createToken = (user) => {
  return jwt.sign(
    {
      id: user.id,
      username: user.username,
      role: user.role,
    },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '8h', jwtid: randomUUID() }
  );
};

const verifyToken = (token) => {
  const decoded = jwt.verify(token, getJwtSecret());
  if (typeof decoded.id !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(decoded.jti) || !Number.isFinite(decoded.exp)) throw new Error('Invalid session');
  return decoded;
};

const issueSession = async (user, transaction) => {
  const token = createToken(user);
  const { jti, exp } = verifyToken(token);
  await LoginSessionModel.create({ id: jti, userId: user.id, expiresAt: new Date(exp * 1000) }, { transaction });
  return token;
};

const resolveSessionUser = async (userId, sessionId) => {
  const session = await LoginSessionModel.findOne({ where: { id: sessionId, userId }, attributes: ['expiresAt'] });
  if (!session || +session.expiresAt <= Date.now()) return null;
  return User.findOne({ id: userId }).lean();
};

const protect = async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: 'Authentication required' });
  }

  let decoded;
  try {
    decoded = verifyToken(token);
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
  try {
    const user = await resolveSessionUser(decoded.id, decoded.jti);

    if (!user) {
      return res.status(401).json({ message: 'Session expired. Please sign in again.' });
    }

    req.user = user;
    req.sessionId = decoded.jti;
    next();
  } catch {
    return res.status(503).json({ message: 'Authentication service temporarily unavailable. Please retry.' });
  }
};

const allowRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'You do not have permission to perform this action' });
    }

    next();
  };
};

module.exports = {
  createToken,
  issueSession,
  verifyToken,
  resolveSessionUser,
  protect,
  allowRoles,
};
