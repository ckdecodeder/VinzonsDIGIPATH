const express = require('express');
const router = express.Router();
const { DocumentType, Document } = require('../models');
const { protect, allowRoles } = require('../middleware/auth');
const { asyncHandler, requireFields, createLogEntry, createHttpError, generateId } = require('../utils/helpers');
const { directoryMutation } = require('../utils/directoryChanges');

const adminOnly = allowRoles('Admin');
const updateOptions = { new: true, runValidators: true };
const mutation = work => directoryMutation(DocumentType, 'document-types', work);
const validateFlags = body => {
  for (const field of ['requiresMayorApproval', 'requiresMayorReception']) {
    if (body[field] !== undefined && typeof body[field] !== 'boolean') {
      throw createHttpError(`${field} must be true or false.`);
    }
  }
};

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
  };
  
  const documentType = new DocumentType(payload);
  await documentType.save();
  await createLogEntry(req, 'document_type_created', `Created document type: ${documentType.category}`, documentType.id);
  return documentType;
}));

router.put('/:id', adminOnly, mutation(async req => {
  validateFlags(req.body);
  const documentType = await DocumentType.findOneAndUpdate({ id: req.params.id }, req.body, updateOptions);
  if (!documentType) throw createHttpError('Document type not found', 404);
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
