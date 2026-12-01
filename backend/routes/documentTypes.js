const express = require('express');
const router = express.Router();
const { DocumentType, Document } = require('../models');
const { protect, allowRoles } = require('../middleware/auth');
const { asyncHandler, requireFields, createLogEntry, createHttpError, generateId } = require('../utils/helpers');
const { directoryMutation } = require('../utils/directoryChanges');
const { typeMayorRequirement, effectiveMayorRequirement, mayorRequirements } = require('../utils/documentRouting');

const adminOnly = allowRoles('Admin');
const updateOptions = { new: true, runValidators: true };
const mutation = work => directoryMutation(DocumentType, 'document-types', work);
const validateFlags = body => {
  for (const field of ['requiresMayorApproval', 'requiresMayorReception']) {
    if (body[field] !== undefined && typeof body[field] !== 'boolean') {
      throw createHttpError(`${field} must be true or false.`);
    }
  }
  if (body.mayorRequirement !== undefined && !mayorRequirements.includes(body.mayorRequirement)) {
    throw createHttpError('Choose Direct, Approval required or Signature required.');
  }
};

function routingFields(body, current = {}) {
  if (body.mayorRequirement !== undefined) return {
    mayorRequirement: body.mayorRequirement,
    requiresMayorApproval: body.mayorRequirement === 'signature',
    requiresMayorReception: false,
    routingTrack: body.mayorRequirement === 'direct' ? 'direct' : 'mayor',
  };
  // Older callers still send the two flags.
  if (body.requiresMayorApproval !== undefined || body.requiresMayorReception !== undefined) {
    const signature = body.requiresMayorApproval ?? current.requiresMayorApproval;
    const reception = body.requiresMayorReception ?? current.requiresMayorReception;
    return { mayorRequirement: signature ? 'signature' : reception ? null : 'direct' };
  }
  return {};
}

router.use(protect);

router.get('/', asyncHandler(async (req, res) => {
  const documentTypes = await DocumentType.find().sort({ id: 1 }).lean();
  res.json(documentTypes);
}));

router.post('/', adminOnly, mutation(async req => {
  requireFields(req.body, ['category']);
  validateFlags(req.body);
  const payload = {
    ...req.body,
    id: req.body.id || generateId('DT'),
    requiresMayorApproval: req.body.requiresMayorApproval ?? false,
    requiresMayorReception: req.body.requiresMayorReception ?? false,
    routingTrack: req.body.routingTrack || 'direct',
    ...routingFields(req.body),
  };
  
  const documentType = new DocumentType(payload);
  await documentType.save();
  await createLogEntry(req, 'document_type_created', `Created document type: ${documentType.category}`, documentType.id);
  return documentType;
}));

router.put('/:id', adminOnly, mutation(async req => {
  validateFlags(req.body);
  const currentType = await DocumentType.findOne({ id: req.params.id }).forUpdate().lean();
  if (!currentType) throw createHttpError('Document type not found', 404);
  const updates = { ...req.body, ...routingFields(req.body, currentType) };
  const previousRequirement = typeMayorRequirement(currentType);
  if (previousRequirement !== typeMayorRequirement({ ...currentType, ...updates })) {
    const active = await Document.find({ documentTypeId: currentType.id, mayorRequirement: null,
      intakeStatus: { $ne: 'Pending Review' },
      status: { $nin: ['Completed', 'Archived'] } }).forUpdate().lean();
    for (const doc of active) {
      const wasForSigning = ['For Signing', 'For Signature'].some(status => [doc.status, doc.preTransitStatus].includes(status));
      const requirement = effectiveMayorRequirement(previousRequirement, wasForSigning ? 'signature' : doc.requestedMayorAction);
      await Document.findOneAndUpdate({ id: doc.id }, { mayorRequirement: requirement }, updateOptions);
    }
  }
  const documentType = await DocumentType.findOneAndUpdate({ id: req.params.id }, updates, updateOptions);
  await createLogEntry(req, 'document_type_updated', `Updated document type: ${documentType.category}`, documentType.id);
  return documentType;
}));

router.delete('/:id', adminOnly, mutation(async req => {
  const documentType = await DocumentType.findOne({ id: req.params.id }).forUpdate().lean();
  if (!documentType) throw createHttpError('Document type not found', 404);
  const documentCount = await Document.countDocuments({ documentTypeId: req.params.id });
  if (documentCount) {
    throw createHttpError('This document type is used by existing documents and cannot be deleted.', 409);
  }

  await DocumentType.findOneAndDelete({ id: req.params.id });
  await createLogEntry(req, 'document_type_deleted', `Deleted document type: ${documentType.category}`, req.params.id);
  return { success: true };
}));

module.exports = router;
