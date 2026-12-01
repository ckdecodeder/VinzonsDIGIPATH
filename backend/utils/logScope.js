const { literal } = require('sequelize');
const { Document, _sequelizeModels: { DocumentModel, TransmissionModel, ArchiveModel } } = require('../models');
const { getVisibleDocumentIdsSql, isGlobalDocumentViewer } = require('./documentScope');

// Resolve linked workflow IDs in SQL so /api/logs never materializes every document ID into memory.
const getScopedLogQuery = async (req) => {
  if (isGlobalDocumentViewer(req)) return {};
  const visibleDocsSql = getVisibleDocumentIdsSql(req, DocumentModel, Document);
  const qg = DocumentModel.sequelize.getQueryInterface().queryGenerator;
  const transTable = qg.quoteTable(TransmissionModel.getTableName());
  const archiveTable = qg.quoteTable(ArchiveModel.getTableName());
  return {
    $or: [
      { userId: req.user.id },
      { referenceId: { $in: literal(`(${visibleDocsSql})`) } },
      { referenceId: { $in: literal(`(SELECT "id" FROM ${transTable} WHERE "documentId" IN (${visibleDocsSql}))`) } },
      { referenceId: { $in: literal(`(SELECT "id" FROM ${archiveTable} WHERE "documentId" IN (${visibleDocsSql}))`) } },
    ],
  };
};
module.exports = { getScopedLogQuery };
