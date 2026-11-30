const { manilaDate } = require('./municipalDate');
const fs = require('node:fs/promises');
const { resolveScanPath } = require('../config/storage');

async function isReadable(file) {
  const source = file?.dataUrl || file?.url || '';
  if (/^data:(?:application\/pdf|image\/(?:jpeg|png|webp));base64,[A-Za-z0-9+/]+={0,2}$/.test(source)) return true;
  const localPath = resolveScanPath(file);
  if (!localPath) return false;
  try {
    const stat = await fs.stat(localPath);
    if (!stat.isFile() || !stat.size) return false;
    await fs.access(localPath, fs.constants.R_OK);
    return true;
  } catch (error) {
    if (!['ENOENT', 'EACCES', 'EPERM'].includes(error.code)) throw error;
  }
  return false;
}

const { createHttpError, generateId } = require('./helpers');
const { canArchiveDocument, destinationReceiptProblem, resolveMayorRequirement } = require('./documentRouting');
const { withModelTransaction } = require('./transactionContext');

function archiveCandidates(doc) {
  if (doc.scannedFiles?.length) return doc.scannedFiles;
  if (!doc.scannedImageUrl) return [];
  const source = doc.scannedImageUrl;
  const inline = source.startsWith('data:');
  return [{
    id: `${doc.id}-scan`, name: `${doc.trackingNumber || doc.id}-scan`,
    ...(inline ? { dataUrl: source, type: source.match(/^data:([^;]+)/)?.[1] } : { url: source }),
  }];
}

async function verifyRetainedArchiveCopies(doc, nextFiles) {
  const pinned = new Set((doc.timeline || []).filter(event => event.action === 'document_archived')
    .map(event => event.finalAttachmentId).filter(Boolean));
  const source = file => resolveScanPath(file) || file?.dataUrl || file?.url;
  for (const id of pinned) {
    const previous = archiveCandidates(doc).find(file => file?.id === id);
    const matches = nextFiles.filter(file => file?.id === id);
    const next = matches.length === 1 ? matches[0] : null;
    if (previous && next && source(next) === source(previous)) continue;
    const legacyData = source(previous)?.match(/^data:[^;]+;base64,(.+)$/)?.[1];
    const nextPath = resolveScanPath(next);
    if (legacyData && nextPath && (await fs.readFile(nextPath)).equals(Buffer.from(legacyData, 'base64'))) continue;
    throw createHttpError('Keep previously archived copies attached. Add any correction as a new attachment.', 409);
  }
}

const createArchiveService = ({ DocumentModel, DocumentTypeModel, TransmissionModel, ArchiveModel }) => {
  const lockDocument = async (id, tx) => {
    const row = await DocumentModel.findOne({ where: { id }, transaction: tx, lock: tx.LOCK.UPDATE });
    if (!row) throw createHttpError('Document not found', 404);
    return row;
  };
  const create = ({ documentId, userId, date, finalAttachmentId, eventFor }) => withModelTransaction(DocumentModel, async tx => {
    const row = await lockDocument(documentId, tx);
    const doc = row.get({ plain: true });
    const receiptProblem = destinationReceiptProblem(doc);
    if (receiptProblem) throw createHttpError(receiptProblem, 409);
    const requirement = await resolveMayorRequirement(doc, id => DocumentTypeModel.findByPk(id, { transaction: tx }));
    if (requirement !== 'direct' && !doc.mayorApprovalCleared) {
      throw createHttpError('Record the required Mayor decision before archiving.', 409);
    }
    const pending = await TransmissionModel.findAll({ where: { documentId }, transaction: tx });
    if ((doc.intakeStatus || 'Approved') !== 'Approved' || !canArchiveDocument({ ...doc, hasPendingTransmission: pending.some(t => !t.get({ plain: true }).receivedBy) })
      || (doc.sendHistory || []).some(e => e.active)) throw createHttpError('Complete processing and attach the final document copy before archiving.', 409);
    const candidates = archiveCandidates(doc);
    const selected = candidates.filter(file => file?.id === finalAttachmentId);
    if (!finalAttachmentId || selected.length !== 1 || !await isReadable(selected[0])) {
      throw createHttpError('Select a readable final copy attached to this document.', 409);
    }
    if (await ArchiveModel.findOne({ where: { documentId }, transaction: tx })) throw createHttpError('This document is already archived.', 409);
    const now = new Date().toISOString();
    const archive = await ArchiveModel.create({ id: generateId('ARC'), documentId, userId, date: date || manilaDate(now), statusBeforeArchive: doc.status,
      finalAttachmentId, createdAt: now, updatedAt: now }, { transaction: tx });
    const event = { ...eventFor(archive.get({ plain: true }), doc), finalAttachmentId };
    await row.update({ status: 'Archived', archivedAt: now, updatedAt: now,
      ...(!doc.scannedFiles?.length ? { scannedFiles: candidates } : {}),
      timeline: [...(doc.timeline || []), event] }, { transaction: tx });
    return { archive: archive.get({ plain: true }), document: row.get({ plain: true }) };
  });
  const remove = async ({ archiveId, eventFor }) => {
    const snapshot = await ArchiveModel.findOne({ where: { id: archiveId } });
    if (!snapshot) throw createHttpError('Archive not found', 404);
    return withModelTransaction(DocumentModel, async tx => {
      const row = await lockDocument(snapshot.get({ plain: true }).documentId, tx);
      const archive = await ArchiveModel.findOne({ where: { id: archiveId }, transaction: tx, lock: tx.LOCK.UPDATE });
      if (!archive) throw createHttpError('Archive no longer exists. Refresh before trying again.', 409);
      const item = archive.get({ plain: true }), doc = row.get({ plain: true });
      if (item.documentId !== doc.id || doc.status !== 'Archived' || !['Completed', 'Signed', 'Acknowledged', 'For Filing'].includes(item.statusBeforeArchive)
        || await ArchiveModel.count({ where: { documentId: doc.id }, transaction: tx }) !== 1) throw createHttpError('Archive state needs reconciliation before it can be restored.', 409);
      await row.update({ status: item.statusBeforeArchive, archivedAt: '', updatedAt: new Date().toISOString(), timeline: [...(doc.timeline || []), eventFor(item, doc)] }, { transaction: tx });
      await archive.destroy({ transaction: tx });
      return { archive: item, document: row.get({ plain: true }) };
    });
  };
  return { create, remove };
};
const service = () => createArchiveService(require('../models')._sequelizeModels);
module.exports = { createArchiveService, verifyRetainedArchiveCopies, archiveDocument: options => service().create(options), restoreArchive: options => service().remove(options) };
