const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { User, _sequelizeModels: { UserModel, LoginSessionModel } } = require('../models');
const { issueSession, protect } = require('../middleware/auth');
const { withModelTransaction } = require('../utils/transactionContext');
const { stripPassword } = require('../utils/sanitize');
const { asyncHandler, requireFields, createLogEntry } = require('../utils/helpers');
const { loginLimiter } = require('../utils/rateLimit');

router.post('/login', loginLimiter, asyncHandler(async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ message: 'Username and password must be text.' });
  }
  const cleanUsername = username.trim();
  requireFields({ username: cleanUsername, password }, ['username', 'password']);

  const login = await withModelTransaction(UserModel, async transaction => {
    const user = await User.findOne({ username: cleanUsername }).select('+password').forUpdate();
    if (!user || !(await user.matchPassword(password))) return null;
    await LoginSessionModel.destroy({ where: { expiresAt: { [Op.lte]: new Date() } }, transaction });
    const token = await issueSession(user, transaction);
    await createLogEntry(req, 'user_login', `${user.fname} ${user.lname} logged in as ${user.role}`, user.id, user.id);
    return { token, user: stripPassword(user) };
  });
  if (!login) {
    return res.status(401).json({ message: 'Invalid username or password' });
  }

  res.json(login);
}));

router.get('/me', protect, asyncHandler(async (req, res) => {
  res.json(stripPassword(req.user));
}));

router.post('/logout', protect, asyncHandler(async (req, res) => {
  const user = req.user;
  await LoginSessionModel.destroy({ where: { id: req.sessionId, userId: user.id } });
  require('../ws/realtimeHub').getRealtimeHub()?.revokeUser(user.id, req.sessionId);
  const loggedOutAt = new Date();
  const stamp = loggedOutAt.toLocaleString('en-PH', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  await createLogEntry(
    req,
    'user_logout',
    `${user.fname} ${user.lname} logged out at ${stamp}`,
    user.id,
    user.id,
  );
  res.json({ ok: true, loggedOutAt: loggedOutAt.toISOString() });
}));

module.exports = router;
