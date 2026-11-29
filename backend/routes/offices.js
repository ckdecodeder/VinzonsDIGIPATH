const express = require('express');
const router = express.Router();
const { Office, User, Document, Transmission, Device } = require('../models');
const { protect, allowRoles } = require('../middleware/auth');
const { asyncHandler, requireFields, createLogEntry, createHttpError, generateId } = require('../utils/helpers');
const { directoryMutation } = require('../utils/directoryChanges');
const { officeDocumentFilter } = require('../utils/officeAssignments');

const adminOnly = allowRoles('Admin');
const updateOptions = { new: true, runValidators: true };
const mutation = work => directoryMutation(Office, 'offices', work);

router.use(protect);

router.get('/', asyncHandler(async (req, res) => {
  const offices = await Office.find().sort({ id: 1 }).lean();
  res.json(offices);
}));

router.post('/', adminOnly, mutation(async req => {
  requireFields(req.body, ['name']);
  const office = new Office({ ...req.body, id: req.body.id || generateId('OFF') });
  await office.save();
  await createLogEntry(req, 'office_created', `Created office: ${office.name}`, office.id);
  return office;
}));

router.put('/:id', adminOnly, mutation(async req => {
  const office = await Office.findOneAndUpdate({ id: req.params.id }, req.body, updateOptions);
  if (!office) throw createHttpError('Office not found', 404);
  await createLogEntry(req, 'office_updated', `Updated office: ${office.name}`, office.id);
  return office;
}));

router.delete('/:id', adminOnly, mutation(async (req, transaction) => {
  const office = await Office.findOne({ id: req.params.id }).forUpdate().lean();
  if (!office) throw createHttpError('Office not found', 404);

  const inUse = await User.countDocuments({ officeId: office.id })
    || await Document._Model.count({ where: officeDocumentFilter(Document._Model, office.id), transaction })
    || await Transmission.countDocuments({ $or: [{ fromOfficeId: office.id }, { toOfficeId: office.id }] })
    || await Device.countDocuments({ assignedTo: office.id });
  if (inUse) {
    throw createHttpError('This office is still used by users, documents, transmissions, or devices. Reassign those records before deleting it.', 409);
  }

  await Office.findOneAndDelete({ id: req.params.id });
  await createLogEntry(req, 'office_deleted', `Deleted office: ${office.name}`, req.params.id);
  return { success: true };
}));

module.exports = router;
