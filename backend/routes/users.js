const express = require('express');
const router = express.Router();
const { User, Office, _sequelizeModels: { UserModel, LoginSessionModel } } = require('../models');
const { withModelTransaction } = require('../utils/transactionContext');
const { protect, allowRoles } = require('../middleware/auth');
const { stripPassword } = require('../utils/sanitize');
const { asyncHandler, requireFields, createLogEntry, generateId, normalizeText } = require('../utils/helpers');
const { broadcastDataInvalidate } = require('../utils/realtime');
const { validateRoleAssignment } = require('../utils/userRoles');
const revokeUserSession = (id) => require('../ws/realtimeHub').getRealtimeHub()?.revokeUser(id);

const adminOnly = allowRoles('Admin');
const approvalRoles = allowRoles('Admin', 'Mayor');

const USER_FIELDS = ['username', 'password', 'fname', 'lname', 'mname', 'role', 'officeId', 'contact', 'email'];

const normalizeUserPayload = (body, { isUpdate = false, allowedFields = USER_FIELDS } = {}) => {
  const source = body && typeof body === 'object' ? body : {};
  const payload = {};
  for (const key of allowedFields) {
    if (source[key] === undefined) continue;
    if (source[key] !== null && typeof source[key] !== 'string') {
      const error = new Error(`Invalid ${key} value.`);
      error.status = 400;
      throw error;
    }
    payload[key] = source[key] === null ? '' : (key === 'password' ? source[key] : normalizeText(source[key]));
  }

  if (isUpdate && !payload.password) {
    delete payload.password;
  }

  return payload;
};

const updateOptions = { new: true, runValidators: true };

const updateAccount = (id, payload) => withModelTransaction(UserModel, async transaction => {
  const user = await User.findOneAndUpdate({ id }, payload, updateOptions);
  if (user && payload.password) await LoginSessionModel.destroy({ where: { userId: id }, transaction });
  return user;
});

router.use(protect);

router.get('/', approvalRoles, asyncHandler(async (req, res) => {
  const users = await User.find().sort({ id: 1 }).lean();
  res.json(users);
}));

router.put('/me/profile', asyncHandler(async (req, res) => {
  const allowedFields = ['username', 'fname', 'lname', 'mname', 'password'];
  const payload = normalizeUserPayload(req.body, { isUpdate: true, allowedFields });

  if (!payload.fname || !payload.lname || !payload.username) {
    return res.status(400).json({ message: 'First name, last name, and username are required.' });
  }

  if (payload.password && payload.password.length < 6) {
    return res.status(400).json({ message: 'Password must be at least 6 characters long' });
  }

  const existingUser = await User.findOne({
    username: payload.username,
    id: { $ne: req.user.id },
  }).lean();
  if (existingUser) {
    return res.status(409).json({ message: 'Username is already taken' });
  }

  const user = await updateAccount(req.user.id, payload);
  if (!user) return res.status(404).json({ message: 'User not found' });
  if (payload.password) revokeUserSession(user.id);
  await createLogEntry(req, 'profile_updated', `Updated profile: ${user.username}`, user.id);
  broadcastDataInvalidate(['users', 'logs']);
  res.json(stripPassword(user));
}));

router.post('/', adminOnly, asyncHandler(async (req, res) => {
  const payload = normalizeUserPayload(req.body);
  requireFields(payload, ['username', 'password', 'fname', 'lname', 'role', 'officeId']);

  if (payload.password.length < 6) {
    return res.status(400).json({ message: 'Password must be at least 6 characters long' });
  }

  const user = await withModelTransaction(UserModel, async () => {
    const existingUser = await User.findOne({ username: payload.username }).lean();
    if (existingUser) {
      const error = new Error('Username is already taken'); error.status = 409; throw error;
    }

    const [offices, existingUsers] = await Promise.all([
      Office.find().lean(),
      User.find().lean(),
    ]);
    const roleError = validateRoleAssignment({
      role: payload.role,
      officeId: payload.officeId,
      offices,
      users: existingUsers,
    });
    if (roleError) {
      const error = new Error(roleError); error.status = 400; throw error;
    }

    const created = new User({ ...payload, id: generateId('USR') });
    await created.save();
    await createLogEntry(req, 'user_created', `Created user account: ${created.username}`, created.id);
    return created;
  });
  broadcastDataInvalidate(['users', 'logs']);
  res.json(stripPassword(user));
}));

router.put('/:id', adminOnly, asyncHandler(async (req, res) => {
  const payload = normalizeUserPayload(req.body, { isUpdate: true });

  if (payload.password && payload.password.length < 6) {
    return res.status(400).json({ message: 'Password must be at least 6 characters long' });
  }

  const user = await withModelTransaction(UserModel, async (transaction) => {
    const currentUser = await User.findOne({ id: req.params.id }).forUpdate().lean();
    if (!currentUser) {
      const error = new Error('User not found'); error.status = 404; throw error;
    }

    if (payload.username) {
      const existingUser = await User.findOne({ username: payload.username, id: { $ne: req.params.id } }).lean();
      if (existingUser) {
        const error = new Error('Username is already taken'); error.status = 409; throw error;
      }
    }

    if (payload.role !== undefined || payload.officeId !== undefined) {
      const nextRole = payload.role !== undefined ? payload.role : currentUser.role;
      const nextOfficeId = payload.officeId !== undefined ? payload.officeId : currentUser.officeId;
      if (!nextOfficeId) {
        const error = new Error('An office assignment is required.'); error.status = 400; throw error;
      }
      const [offices, existingUsers] = await Promise.all([
        Office.find().lean(),
        User.find().lean(),
      ]);
      const roleError = validateRoleAssignment({
        role: nextRole,
        officeId: nextOfficeId,
        offices,
        users: existingUsers,
        excludeUserId: req.params.id,
      });
      if (roleError) {
        const error = new Error(roleError); error.status = 400; throw error;
      }
    }

    const updated = await User.findOneAndUpdate({ id: req.params.id }, payload, updateOptions);
    if (updated && payload.password) await LoginSessionModel.destroy({ where: { userId: req.params.id }, transaction });
    await createLogEntry(req, 'user_updated', `Updated user account: ${updated.username}`, updated.id);
    return updated;
  });
  revokeUserSession(user.id);
  broadcastDataInvalidate(['users', 'logs']);
  res.json(stripPassword(user));
}));

router.delete('/:id', adminOnly, asyncHandler(async (req, res) => {
  const user = await User.findOne({ id: req.params.id }).lean();
  if (!user) return res.status(404).json({ message: 'User not found' });
  if (req.params.id === req.user.id) {
    return res.status(400).json({ message: 'You cannot delete the account you are currently using' });
  }

  // Historical receipt and audit identities must survive account removal.
  // Clearing receivedBy would turn a completed delivery back into a pending one.
  await User.findOneAndDelete({ id: req.params.id });
  revokeUserSession(req.params.id);
  await createLogEntry(req, 'user_deleted', `Deleted user account: ${user.username}`, req.params.id);
  broadcastDataInvalidate(['users', 'logs', 'documents', 'transmissions', 'archives']);
  res.json({ success: true });
}));

module.exports = router;
