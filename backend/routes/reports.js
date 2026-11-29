const { manilaDate, dateRangeError, reportDateCandidates } = require('../utils/municipalDate');
const { literal } = require('sequelize');
const { andFilters } = require('../utils/listing');
const express = require('express');
const router = express.Router();
const path = require('path');
const { Document, Transmission, Archive, Office, User, DocumentType, Log } = require('../models');
const { protect } = require('../middleware/auth');
const { getScopedLogQuery } = require('../utils/logScope');
const { WORD_MIME, buildOfficialReportDocx } = require('../utils/reportDocx');
const {
  asyncHandler,
  createHttpError,
  isApprovalRole,
  normalizeText,
  buildReportFileName,
  workflowStatuses,
  normalizeWorkflowStatus,
} = require('../utils/helpers');
const {
  getScopedDocumentQueryWithTransmissions,
  getScopedTransmissionQuery,
} = require('../utils/documentScope');

const reportTemplatePath = process.env.REPORT_TEMPLATE_PATH || path.join(__dirname, '..', 'templates', 'Vinzons_Report_Template.docx');

const reportCategories = {
  summary: 'Summary',
  documents: 'Documents',
  transmissions: 'Transmissions',
  offices: 'By Office',
  activity: 'Activity',
};

const priorityLabels = {
  urgent: 'Urgent',
  high: 'High',
  normal: 'Normal',
  low: 'Low',
};

const getFullName = (user) => {
  if (!user) return 'Unknown';
  return `${user.fname || ''} ${user.mname || ''} ${user.lname || ''}`.replace(/\s+/g, ' ').trim() || user.username || 'Unknown';
};

const formatReportDate = (value, withTime = false) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  if (withTime && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return date.toLocaleString('en-PH', {
      timeZone: 'Asia/Manila',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
  }
  return date.toLocaleString('en-PH', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
};

const inReportRange = (item, field, dateFrom, dateTo) => {
  if (!dateFrom && !dateTo) return true;
  const key = manilaDate(item?.[field] || '');
  if (!key) return false;
  if (dateFrom && key < dateFrom) return false;
  if (dateTo && key > dateTo) return false;
  return true;
};

const getOfficeMap = (offices) => offices.reduce((map, office) => {
  map[office.id] = office.name;
  return map;
}, {});

const getUserMap = (users) => users.reduce((map, user) => {
  map[user.id] = user;
  return map;
}, {});

const getDocumentTypeMap = (documentTypes) => documentTypes.reduce((map, item) => {
  map[item.id] = item.category;
  return map;
}, {});

const reportStatus = (doc) => {
  if (doc.status === 'For Signature') return 'For Signing';
  if (doc.status === 'Acknoweledged') return 'Acknowledged';
  return normalizeWorkflowStatus(doc.status, doc.status || 'Received');
};

const percentText = (value, total) => {
  if (!total) return '0%';
  return `${Math.round((value / total) * 100)}%`;
};

const buildReportData = async (req, category, dateFrom, dateTo) => {
  if (!Object.hasOwn(reportCategories, category)) {
    throw createHttpError(`Unknown report category: ${category}`, 400);
  }
  if (category === 'activity' && !isApprovalRole(req)) {
    throw createHttpError('Activity reports are available to Admin and Mayor users only', 403);
  }

  const scope = await getScopedDocumentQueryWithTransmissions(req);
  const model = Document._Model;
  // An archive can fall in range even when its visible document was registered years earlier.
  const visibleIds = model.sequelize.getQueryInterface().queryGenerator.selectQuery(model.getTableName(), {
    attributes: ['id'], where: Document._buildWhere(scope),
  }, model).replace(/;$/, '');
  const range = field => reportDateCandidates(field, dateFrom, dateTo);
  const [documents, transmissions, archives, logs] = await Promise.all([
    Document.find(andFilters(scope, range('dateReceived')))
      .select(category === 'documents' ? 'id status documentDirection dateReceived trackingNumber subject documentTypeId documentTypeOther priorityLevel' : 'id status documentDirection dateReceived')
      .sort({ createdAt: -1, dateReceived: -1, id: -1 }).lean(),
    Transmission.find(andFilters(getScopedTransmissionQuery(req), range('transmissionDate')))
      .select('id documentId transmissionDate receivedAt receivedBy sentBy fromOfficeId toOfficeId')
      .sort({ createdAt: -1, transmissionDate: -1, id: -1 }).lean(),
    Archive.find(andFilters({ documentId: { $in: literal(`(${visibleIds})`) } }, range('date'))).select('date').lean(),
    category === 'activity' ? Log.find(andFilters(await getScopedLogQuery(req), range('timestamp')))
      .sort({ timestamp: -1, id: -1 }).lean() : [],
  ]);
  const filteredDocs = documents.filter((doc) => inReportRange(doc, 'dateReceived', dateFrom, dateTo));
  const filteredTransmissions = transmissions.filter((transmission) => inReportRange(transmission, 'transmissionDate', dateFrom, dateTo));
  const filteredArchives = archives.filter((archive) => inReportRange(archive, 'date', dateFrom, dateTo));
  const filteredLogs = logs.filter((log) => inReportRange(log, 'timestamp', dateFrom, dateTo));
  const lookup = (collection, ids, fields, visibility = {}) => {
    const wanted = [...new Set(ids.filter(Boolean))];
    return wanted.length ? collection.find(andFilters(visibility, { id: { $in: wanted } })).select(fields).sort({ id: 1 }).lean() : [];
  };
  const [offices, users, documentTypes, linkedDocs] = await Promise.all([
    ['transmissions', 'offices'].includes(category) ? lookup(Office, filteredTransmissions.flatMap(t => [t.fromOfficeId, t.toOfficeId]), 'id name') : [],
    lookup(User, category === 'activity' ? filteredLogs.map(l => l.userId) : category === 'transmissions' ? filteredTransmissions.map(t => t.sentBy) : [], 'id fname mname lname username role'),
    category === 'documents' ? lookup(DocumentType, filteredDocs.map(d => d.documentTypeId), 'id category') : [],
    category === 'transmissions' ? lookup(Document, filteredTransmissions.map(t => t.documentId), 'id subject trackingNumber', scope) : [],
  ]);
  const officeMap = getOfficeMap(offices);
  const userMap = getUserMap(users);
  const documentTypeMap = getDocumentTypeMap(documentTypes);
  const docMap = linkedDocs.reduce((map, doc) => {
    map[doc.id] = doc;
    return map;
  }, {});
  const officeName = (officeId, fallback = '') => fallback || officeMap[officeId] || officeId || 'Not recorded';
  const userName = (userId) => getFullName(userMap[userId]);
  const docTypeName = (doc) => {
    if (doc.documentTypeOther) return doc.documentTypeOther;
    return documentTypeMap[doc.documentTypeId] || doc.documentTypeId || 'Unknown';
  };
  const statusCounts = new Map([...workflowStatuses, 'Returned to Sender', 'Processing'].map(status => [status, 0]));
  for (const doc of filteredDocs) {
    const status = reportStatus(doc);
    statusCounts.set(status, (statusCounts.get(status) || 0) + 1);
  }
  const pendingTransmissions = filteredTransmissions.filter((item) => !item.receivedBy).length;
  const completedTransmissions = filteredTransmissions.length - pendingTransmissions;
  const incomingCount = filteredDocs.filter((doc) => doc.documentDirection === 'Incoming').length;
  const outgoingCount = filteredDocs.filter((doc) => doc.documentDirection === 'Outgoing').length;
  const summaryRows = [
    ['Documents', 'Total Documents', String(filteredDocs.length), `${incomingCount} incoming / ${outgoingCount} outgoing`],
    ...Array.from(statusCounts, ([status, count]) => ['Documents', status, String(count), percentText(count, filteredDocs.length)]),
    ['Routing', 'Total Transmissions', String(filteredTransmissions.length), `${pendingTransmissions} pending / ${completedTransmissions} completed`],
    ['Archives', 'Archived Records', String(filteredArchives.length), 'Visible archived records in coverage'],
  ];

  if (category === 'transmissions') {
    return {
      summaryRows,
      tableTitle: 'Transmission Report',
      headers: ['ID', 'Document', 'From', 'To', 'Sent By', 'Status'],
      rows: filteredTransmissions.map((transmission) => {
        const doc = docMap[transmission.documentId];
        return [
          transmission.id,
          doc ? `${doc.trackingNumber || doc.id} - ${doc.subject}` : transmission.documentId,
          officeName(transmission.fromOfficeId),
          officeName(transmission.toOfficeId),
          userName(transmission.sentBy),
          transmission.receivedBy
            ? `Completed (${formatReportDate(transmission.receivedAt || transmission.transmissionDate)})`
            : `Pending (${formatReportDate(transmission.transmissionDate)})`,
        ];
      }),
    };
  }

  if (category === 'offices') {
    const officeStats = offices.map((office) => {
      const sentFrom = filteredTransmissions.filter((item) => item.fromOfficeId === office.id).length;
      const receivedTo = filteredTransmissions.filter((item) => item.toOfficeId === office.id).length;
      return { office, sentFrom, receivedTo, total: sentFrom + receivedTo };
    }).filter((item) => item.total > 0).sort((a, b) => b.total - a.total);
    const totalOfficeMovement = officeStats.reduce((sum, item) => sum + item.total, 0);

    return {
      summaryRows,
      tableTitle: 'Office Movement Report',
      headers: ['Office', 'Sent From', 'Sent To', 'Total', 'Share', 'Notes'],
      rows: officeStats.map((item) => [
        item.office.name,
        String(item.sentFrom),
        String(item.receivedTo),
        String(item.total),
        percentText(item.total, totalOfficeMovement),
        'Office movement count',
      ]),
    };
  }

  if (category === 'activity') {
    return {
      summaryRows,
      tableTitle: 'Activity Log Report',
      headers: ['Date / Time', 'User', 'Role', 'Action', 'Reference', 'Details'],
      rows: filteredLogs.map((log) => {
        const user = userMap[log.userId];
        return [
          formatReportDate(log.timestamp, true),
          getFullName(user),
          user?.role || '',
          log.action,
          log.referenceId || '',
          log.details || '',
        ];
      }),
    };
  }

  if (category === 'summary') {
    return {
      recordCount: filteredDocs.length,
      summaryRows,
      tableTitle: '',
      headers: [],
      rows: [],
    };
  }

  return {
    summaryRows,
    tableTitle: 'Document Report Table',
    headers: ['Tracking #', 'Subject', 'Type', 'Status', 'Priority', 'Date'],
    rows: filteredDocs.map((doc) => [
      doc.trackingNumber,
      doc.subject,
      docTypeName(doc),
      reportStatus(doc),
      priorityLabels[doc.priorityLevel] || doc.priorityLevel || 'Normal',
      formatReportDate(doc.dateReceived),
    ]),
  };
};

router.use(protect);

router.get('/export', asyncHandler(async (req, res) => {
  const category = normalizeText(req.query.category || 'summary');
  const dateFrom = normalizeText(req.query.dateFrom || '');
  const dateTo = normalizeText(req.query.dateTo || '');
  const rangeError = dateRangeError(dateFrom, dateTo);
  if (rangeError) throw createHttpError(rangeError);
  const categoryLabel = reportCategories[category];
  const userOffice = req.user.officeId ? await Office.findOne({ id: req.user.officeId }).lean() : null;
  const generatedDate = new Date();
  const coverage = `${dateFrom || 'Start'} to ${dateTo || 'Present'}`;
  const reportData = await buildReportData(req, category, dateFrom, dateTo);
  const preparedBy = getFullName(req.user);
  const reportBuffer = buildOfficialReportDocx({
    templatePath: reportTemplatePath,
    category,
    title: 'DigiPath Official Report',
    categoryLabel,
    preparedBy,
    role: req.user.role,
    office: userOffice?.name || req.user.officeId || 'All visible offices',
    coverage,
    generatedAt: formatReportDate(generatedDate, true),
    generatedDate: formatReportDate(generatedDate),
    recordCount: reportData.recordCount ?? reportData.rows.length,
    reviewedBy: isApprovalRole(req) ? preparedBy : '',
    summaryRows: reportData.summaryRows,
    tableTitle: reportData.tableTitle,
    headers: reportData.headers,
    rows: reportData.rows,
  });
  const filename = buildReportFileName(categoryLabel, generatedDate);

  const { createLogEntry } = require('../utils/helpers');
  await createLogEntry(req, 'report_exported', `Exported ${categoryLabel} report using official Word template`, category);
  res.setHeader('Content-Type', WORD_MIME);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Length', reportBuffer.length);
  res.send(reportBuffer);
}));

module.exports = router;
