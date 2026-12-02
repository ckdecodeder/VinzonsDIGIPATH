/**
 * backend/models/index.js
 *
 * Defines all Sequelize table schemas and wraps each one with ModelWrapper
 * so the existing route handlers can call Mongoose-style methods unchanged.
 */
const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');
const { ModelWrapper } = require('./ModelWrapper');

// ─── Schema definitions ────────────────────────────────────────────────────────

const OfficeModel = sequelize
  ? sequelize.define('Office', {
      id:        { type: DataTypes.STRING, primaryKey: true },
      name:      { type: DataTypes.STRING, allowNull: false },
      acronym:   { type: DataTypes.STRING },
      type:      { type: DataTypes.TEXT },
      headName:  { type: DataTypes.STRING },
      headTitle: { type: DataTypes.STRING },
      contact:   { type: DataTypes.STRING },
      email:     { type: DataTypes.TEXT },
      createdAt: { type: DataTypes.STRING },
      updatedAt: { type: DataTypes.STRING },
    }, { tableName: 'offices', timestamps: false })
  : null;

const UserModel = sequelize
  ? sequelize.define('User', {
      id:        { type: DataTypes.STRING, primaryKey: true },
      username:  { type: DataTypes.STRING, allowNull: false, unique: true },
      password:  { type: DataTypes.STRING, allowNull: false },
      fname:     { type: DataTypes.STRING, allowNull: false },
      lname:     { type: DataTypes.STRING, allowNull: false },
      mname:     { type: DataTypes.TEXT },
      role:      { type: DataTypes.STRING, defaultValue: 'Receptionist' },
      officeId:  { type: DataTypes.STRING },
      contact:   { type: DataTypes.STRING },
      email:     { type: DataTypes.TEXT },
    }, { tableName: 'users', timestamps: false })
  : null;

const LoginSessionModel = sequelize ? sequelize.define('LoginSession', {
  id: { type: DataTypes.UUID, primaryKey: true },
  userId: { type: DataTypes.STRING, allowNull: false, references: { model: UserModel, key: 'id' }, onDelete: 'CASCADE' },
  expiresAt: { type: DataTypes.DATE, allowNull: false },
}, { tableName: 'login_sessions', timestamps: false, indexes: [{ fields: ['userId'] }, { fields: ['expiresAt'] }] }) : null;

const DocumentTypeModel = sequelize
  ? sequelize.define('DocumentType', {
      id:                    { type: DataTypes.STRING, primaryKey: true },
      category:              { type: DataTypes.STRING, allowNull: false },
      // Phase 1 — Workflow routing fields
      requiresMayorApproval: { type: DataTypes.BOOLEAN, defaultValue: false },
      requiresMayorReception: { type: DataTypes.BOOLEAN, defaultValue: false },
      mayorRequirement:      { type: DataTypes.TEXT, validate: { isIn: [['direct', 'approval', 'signature']] } },
      routingTrack:          { type: DataTypes.STRING, defaultValue: 'direct' },
      createdAt:             { type: DataTypes.STRING },
      updatedAt:             { type: DataTypes.STRING },
    }, { tableName: 'document_types', timestamps: false })
  : null;

const DocumentModel = sequelize
  ? sequelize.define('Document', {
      id:                           { type: DataTypes.STRING, primaryKey: true },
      trackingNumber:               { type: DataTypes.STRING, allowNull: false, unique: true },
      subject:                      { type: DataTypes.STRING, allowNull: false },
      documentDirection:            { type: DataTypes.TEXT },
      status:                       { type: DataTypes.TEXT },
      preTransitStatus:             { type: DataTypes.TEXT },
      intakeStatus:                 { type: DataTypes.STRING, defaultValue: 'Approved' },
      verifiedBy:                   { type: DataTypes.TEXT },
      verifiedAt:                   { type: DataTypes.TEXT },
      rejectionReason:              { type: DataTypes.TEXT },
      priorityLevel:                { type: DataTypes.TEXT },
      dateReceived:                 { type: DataTypes.TEXT },
      documentTypeId:               { type: DataTypes.TEXT },
      documentTypeOther:            { type: DataTypes.TEXT },
      originOfficeId:               { type: DataTypes.TEXT },
      intakeOfficeId:               { type: DataTypes.TEXT },
      originOfficeOther:            { type: DataTypes.TEXT },
      currentOfficeId:              { type: DataTypes.TEXT },
      destinationOfficeId:          { type: DataTypes.TEXT },
      destinationOfficeOther:       { type: DataTypes.TEXT },
      rfidTag:                      { type: DataTypes.TEXT },
      lastDetectedOfficeId:         { type: DataTypes.TEXT },
      lastDetectedAt:               { type: DataTypes.TEXT },
      lastRoutedAt:                 { type: DataTypes.TEXT },
      completedAt:                  { type: DataTypes.TEXT },
      archivedAt:                   { type: DataTypes.TEXT },
      senderName:                   { type: DataTypes.TEXT },
      senderContact:                { type: DataTypes.TEXT },
      senderEmail:                  { type: DataTypes.TEXT },
      notifySender:                 { type: DataTypes.BOOLEAN, defaultValue: true },
      senderNotificationConsent:    { type: DataTypes.BOOLEAN, defaultValue: true },
      senderNotificationChannels:   { type: DataTypes.JSONB, defaultValue: [] },
      remarks:                      { type: DataTypes.TEXT },
      scannedText:                  { type: DataTypes.TEXT },
      scannedImageUrl:              { type: DataTypes.TEXT },
      scannedFiles:                 { type: DataTypes.JSONB, defaultValue: [] },
      sendHistory:                  { type: DataTypes.JSONB, defaultValue: [] },
      sendQueue:                    { type: DataTypes.JSONB, defaultValue: [] },
      timeline:                     { type: DataTypes.JSONB, defaultValue: [] },
      // Phase 1 — Workflow routing fields
      requestedMayorAction: { type: DataTypes.TEXT },
      requiredDestinationOfficeId: { type: DataTypes.TEXT },
      destinationReceiptConfirmed: { type: DataTypes.BOOLEAN, defaultValue: false },
      localReceiptRequired:         { type: DataTypes.BOOLEAN },
      localReceiptConfirmed:        { type: DataTypes.BOOLEAN },
      mayorRequirement:             { type: DataTypes.TEXT, validate: { isIn: [['direct', 'approval', 'signature']] } },
      routePlan:                    { type: DataTypes.JSONB, defaultValue: [] },
      routeStep:                    { type: DataTypes.INTEGER, defaultValue: 0 },
      mayorApprovalCleared:         { type: DataTypes.BOOLEAN, defaultValue: false },
      createdAt:                    { type: DataTypes.TEXT },
      updatedAt:                    { type: DataTypes.TEXT },
    }, { tableName: 'documents', timestamps: false })
  : null;

const TransmissionModel = sequelize
  ? sequelize.define('Transmission', {
      id:                    { type: DataTypes.STRING, primaryKey: true },
      documentId:            { type: DataTypes.TEXT },
      fromOfficeId:          { type: DataTypes.TEXT },
      toOfficeId:            { type: DataTypes.TEXT },
      sentBy:                { type: DataTypes.TEXT },
      receivedBy:            { type: DataTypes.TEXT },
      receivedAt:            { type: DataTypes.TEXT },
      transmissionDate:      { type: DataTypes.TEXT },
      transmissionType:      { type: DataTypes.TEXT },
      acknowledgementRemarks:{ type: DataTypes.TEXT },
      createdAt:             { type: DataTypes.TEXT },
      updatedAt:             { type: DataTypes.TEXT },
    }, { tableName: 'transmissions', timestamps: false })
  : null;

const ArchiveModel = sequelize
  ? sequelize.define('Archive', {
      id:                  { type: DataTypes.STRING, primaryKey: true },
      documentId:          { type: DataTypes.TEXT },
      userId:              { type: DataTypes.TEXT },
      date:                { type: DataTypes.TEXT },
      statusBeforeArchive: { type: DataTypes.STRING },
      finalAttachmentId:   { type: DataTypes.TEXT },
      createdAt:           { type: DataTypes.TEXT },
      updatedAt:           { type: DataTypes.TEXT },
    }, { tableName: 'archives', timestamps: false })
  : null;

const DeviceModel = sequelize
  ? sequelize.define('Device', {
      id:           { type: DataTypes.STRING, primaryKey: true },
      name:         { type: DataTypes.TEXT },
      model:        { type: DataTypes.TEXT },
      type:         { type: DataTypes.TEXT },
      status:       { type: DataTypes.TEXT },
      ip:           { type: DataTypes.TEXT },
      bridgeUrl:    { type: DataTypes.TEXT },
      location:     { type: DataTypes.TEXT },
      lastActive:   { type: DataTypes.STRING },
      firmware:     { type: DataTypes.TEXT },
      serialNumber: { type: DataTypes.STRING },
      resolution:   { type: DataTypes.STRING },
      assignedTo:   { type: DataTypes.STRING },
      scanCount:    { type: DataTypes.INTEGER, defaultValue: 0 },
      createdAt:    { type: DataTypes.TEXT },
      updatedAt:    { type: DataTypes.TEXT },
    }, { tableName: 'devices', timestamps: false })
  : null;

const DeviceEventModel = sequelize
  ? sequelize.define('DeviceEvent', {
      id:          { type: DataTypes.STRING, primaryKey: true },
      deviceId:    { type: DataTypes.TEXT },
      eventType:   { type: DataTypes.STRING },
      documentId:  { type: DataTypes.STRING },
      officeId:    { type: DataTypes.TEXT },
      rfidTag:     { type: DataTypes.TEXT },
      status:      { type: DataTypes.TEXT },
      signalStrength: { type: DataTypes.STRING },
      details:     { type: DataTypes.TEXT },
      payload:     { type: DataTypes.JSONB, defaultValue: {} },
      recordedBy:  { type: DataTypes.STRING },
      timestamp:   { type: DataTypes.STRING },
    }, { tableName: 'device_events', timestamps: false })
  : null;

const CommandModel = sequelize
  ? sequelize.define('Command', {
      id:               { type: DataTypes.STRING, primaryKey: true },
      deviceId:         { type: DataTypes.TEXT },
      command:          { type: DataTypes.TEXT },
      status:           { type: DataTypes.STRING, defaultValue: 'Pending' },
      payload:          { type: DataTypes.JSONB, defaultValue: {} },
      requestedBy:      { type: DataTypes.TEXT },
      resultDocumentId: { type: DataTypes.STRING },
      errorMessage:     { type: DataTypes.TEXT },
      executedAt:       { type: DataTypes.TEXT },
      createdAt:        { type: DataTypes.TEXT },
    }, { tableName: 'commands', timestamps: false })
  : null;

const NotificationModel = sequelize
  ? sequelize.define('Notification', {
      id:            { type: DataTypes.STRING, primaryKey: true },
      userId:        { type: DataTypes.TEXT },
      officeId:      { type: DataTypes.TEXT },
      role:          { type: DataTypes.TEXT },
      title:         { type: DataTypes.TEXT },
      message:       { type: DataTypes.TEXT },
      type:          { type: DataTypes.STRING, defaultValue: 'info' },
      referenceType: { type: DataTypes.STRING },
      referenceId:   { type: DataTypes.STRING },
      page:          { type: DataTypes.TEXT },
      readBy:        { type: DataTypes.JSONB, defaultValue: [] },
      createdAt:     { type: DataTypes.TEXT },
    }, { tableName: 'notifications', timestamps: false })
  : null;

const LogModel = sequelize
  ? sequelize.define('Log', {
      id:          { type: DataTypes.STRING, primaryKey: true },
      action:      { type: DataTypes.TEXT },
      userId:      { type: DataTypes.TEXT },
      details:     { type: DataTypes.TEXT },
      referenceId: { type: DataTypes.STRING },
      timestamp:   { type: DataTypes.STRING },
    }, { tableName: 'logs', timestamps: false })
  : null;

// A fresh outbox; legacy sender_notifications rows are never imported or dispatched.
const SmsNotificationModel = sequelize ? sequelize.define('SmsNotification', {
  id: { type: DataTypes.STRING, primaryKey: true },
  sequence: { type: DataTypes.BIGINT, autoIncrement: true, allowNull: false, unique: true },
  eventKey: { type: DataTypes.STRING(64), allowNull: false, unique: true },
  documentId: { type: DataTypes.STRING, allowNull: false, references: { model: DocumentModel, key: 'id' }, onDelete: 'CASCADE' },
  trackingNumber: { type: DataTypes.TEXT }, eventType: { type: DataTypes.STRING },
  recipient: { type: DataTypes.STRING(20), allowNull: false },
  subject: { type: DataTypes.TEXT }, message: { type: DataTypes.STRING(160), allowNull: false },
  status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'Paused' },
  retryable: { type: DataTypes.BOOLEAN, defaultValue: false },
  attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  requestId: { type: DataTypes.UUID }, providerMessageId: { type: DataTypes.UUID },
  senderNumber: { type: DataTypes.STRING(20) }, sim: { type: DataTypes.STRING },
  errorMessage: { type: DataTypes.TEXT, defaultValue: '' }, createdBy: { type: DataTypes.STRING },
  createdAt: { type: DataTypes.DATE, allowNull: false }, expiresAt: { type: DataTypes.DATE, allowNull: false },
  lastAttemptAt: { type: DataTypes.DATE }, nextPollAt: { type: DataTypes.DATE },
  sentAt: { type: DataTypes.DATE }, deliveredAt: { type: DataTypes.DATE },
}, { tableName: 'sender_sms_outbox', timestamps: false,
  indexes: [{ fields: ['documentId', 'createdAt'] }, { fields: ['status', 'sequence'] }, { fields: ['status', 'createdAt'] }, { fields: ['lastAttemptAt'] }, { fields: ['nextPollAt'] }] }) : null;

if (OfficeModel) require('../utils/officeAssignments').installOfficeAssignmentLocks({
  OfficeModel, UserModel, DeviceModel, DocumentModel, TransmissionModel,
});
let smsService;
let smsNotify = () => {};
const setSmsNotify = (fn) => { smsNotify = typeof fn === 'function' ? fn : () => {}; };
if (DocumentModel) require('../utils/sms').installSmsDocumentHooks({ DocumentModel, SmsNotificationModel, OfficeModel,
  ready: () => require('../services/httpSms').getSmsConfig().ready,
  onQueued: () => smsService?.wake?.() });
smsService = require('../services/smsOutbox').createSmsOutboxService({ DocumentModel, SmsNotificationModel,
  notify: keys => smsNotify(keys) });

// ─── Sync all tables to database ──────────────────────────────────────────────
const migrateDocumentTypeCategory = async () => {
  await sequelize.query(`
    ALTER TABLE document_types
    ADD COLUMN IF NOT EXISTS category TEXT;
  `);
  await sequelize.query(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'document_types' AND column_name = 'name'
      ) THEN
        UPDATE document_types SET category = name WHERE category IS NULL;
        ALTER TABLE document_types DROP COLUMN name;
      END IF;
    END$$;
  `);
};

const migrateDeviceBridgeUrl = async () => {
  await sequelize.query(`
    ALTER TABLE devices
    ADD COLUMN IF NOT EXISTS "bridgeUrl" TEXT;
  `);
};

const migrateDocumentSendFields = async () => {
  await sequelize.query(`
    ALTER TABLE documents
    ADD COLUMN IF NOT EXISTS "sendHistory" JSONB DEFAULT '[]'::jsonb;
  `);
  await sequelize.query(`
    ALTER TABLE documents
    ADD COLUMN IF NOT EXISTS "sendQueue" JSONB DEFAULT '[]'::jsonb;
  `);
};

// Phase 1 — Add routing fields to document_types table
const migrateDocumentTypeRoutingFields = async () => {
  await sequelize.query(`
    ALTER TABLE document_types
    ADD COLUMN IF NOT EXISTS "requiresMayorApproval" BOOLEAN DEFAULT false;
  `);
  await sequelize.query(`
    ALTER TABLE document_types
    ADD COLUMN IF NOT EXISTS "routingTrack" TEXT DEFAULT 'direct';
  `);
  await sequelize.query(`
    ALTER TABLE document_types
    ADD COLUMN IF NOT EXISTS "requiresMayorReception" BOOLEAN DEFAULT false,
    ADD COLUMN IF NOT EXISTS "mayorRequirement" TEXT;
  `);
};

// Phase 1 — Add routing fields to documents table
const migrateDocumentRoutingFields = async () => {
  await sequelize.query(`ALTER TABLE documents ADD COLUMN IF NOT EXISTS "intakeOfficeId" TEXT;`);
  await sequelize.query(`UPDATE documents SET "intakeOfficeId" = "originOfficeId" WHERE "intakeOfficeId" IS NULL AND "documentDirection" = 'Incoming';`);
  await sequelize.query(`
    ALTER TABLE documents
    ADD COLUMN IF NOT EXISTS "requestedMayorAction" TEXT,
    ADD COLUMN IF NOT EXISTS "requiredDestinationOfficeId" TEXT,
    ADD COLUMN IF NOT EXISTS "destinationReceiptConfirmed" BOOLEAN DEFAULT false,
    ADD COLUMN IF NOT EXISTS "routePlan" JSONB DEFAULT '[]'::jsonb;
  `);
  await sequelize.query(`
    ALTER TABLE documents
    ADD COLUMN IF NOT EXISTS "routeStep" INTEGER DEFAULT 0;
  `);
  await sequelize.query(`
    ALTER TABLE documents
    ADD COLUMN IF NOT EXISTS "mayorApprovalCleared" BOOLEAN DEFAULT false,
    ADD COLUMN IF NOT EXISTS "mayorRequirement" TEXT,
    ADD COLUMN IF NOT EXISTS "localReceiptRequired" BOOLEAN,
    ADD COLUMN IF NOT EXISTS "localReceiptConfirmed" BOOLEAN;
  `);
};

const syncModels = async () => {
  if (!sequelize) return;
  // Create missing tables first so brand-new databases can run follow-up column migrations safely.
  // Use sync() without alter — alter:true would try to downgrade TEXT -> VARCHAR(255).
  await sequelize.sync();
  await migrateDocumentTypeCategory();
  await migrateDeviceBridgeUrl();
  await migrateDocumentSendFields();
  await migrateDocumentTypeRoutingFields();
  await migrateDocumentRoutingFields();
  await sequelize.query('ALTER TABLE IF EXISTS archives ADD COLUMN IF NOT EXISTS "finalAttachmentId" TEXT;');
  const indexStatements = [
    'CREATE INDEX IF NOT EXISTS idx_documents_office_status ON documents ("currentOfficeId", status)',
    'CREATE INDEX IF NOT EXISTS idx_documents_destination ON documents ("destinationOfficeId")',
    'CREATE INDEX IF NOT EXISTS idx_documents_date_received ON documents ("dateReceived")',
    'CREATE INDEX IF NOT EXISTS idx_documents_tracking_lower ON documents (lower("trackingNumber"))',
    'CREATE INDEX IF NOT EXISTS idx_transmissions_document ON transmissions ("documentId")',
    'CREATE INDEX IF NOT EXISTS idx_transmissions_to_pending ON transmissions ("toOfficeId", "receivedBy")',
    'CREATE INDEX IF NOT EXISTS idx_transmissions_from ON transmissions ("fromOfficeId")',
    'CREATE INDEX IF NOT EXISTS idx_archives_document ON archives ("documentId")',
    'CREATE INDEX IF NOT EXISTS idx_device_events_lookup ON device_events ("deviceId", "recordedBy", "eventType", "timestamp")',
    'CREATE INDEX IF NOT EXISTS idx_commands_device_status ON commands ("deviceId", status, "createdAt")',
    'CREATE INDEX IF NOT EXISTS idx_logs_timestamp ON logs ("timestamp")',
    'CREATE INDEX IF NOT EXISTS idx_logs_reference ON logs ("referenceId")',
    'CREATE INDEX IF NOT EXISTS idx_logs_user ON logs ("userId")',
    'CREATE INDEX IF NOT EXISTS idx_notifications_office_created ON notifications ("officeId", "createdAt")',
  ];
  for (const sql of indexStatements) {
    await sequelize.query(sql);
  }
  console.log('All PostgreSQL tables verified.');
};

// ─── Build compatibility wrappers ─────────────────────────────────────────────
const makeModel = (SeqModel) => {
  if (!SeqModel) {
    // Return a stub that throws a helpful error if DB is not connected
    const stub = new Proxy({}, {
      get: () => () => Promise.reject(new Error('Database is not connected')),
    });
    return stub;
  }
  const wrapper = new ModelWrapper(SeqModel);
  return ModelWrapper.makeConstructable(wrapper);
};

const Office             = makeModel(OfficeModel);
const User               = makeModel(UserModel);
const DocumentType       = makeModel(DocumentTypeModel);
const Document           = makeModel(DocumentModel);
const Transmission       = makeModel(TransmissionModel);
const Archive            = makeModel(ArchiveModel);
const Device             = makeModel(DeviceModel);
const DeviceEvent        = makeModel(DeviceEventModel);
const Command            = makeModel(CommandModel);
const Notification       = makeModel(NotificationModel);
const Log                = makeModel(LogModel);

module.exports = {
  // Raw Sequelize models (used by migration script)
  _sequelizeModels: {
    OfficeModel,
    UserModel,
    LoginSessionModel,
    DocumentTypeModel,
    DocumentModel,
    TransmissionModel,
    ArchiveModel,
    DeviceModel,
    DeviceEventModel,
    CommandModel,
    NotificationModel,
    SmsNotificationModel,
    LogModel,
  },
  syncModels,
  smsService,
  setSmsNotify,
  // Wrapped models (used by all route handlers)
  Office,
  User,
  DocumentType,
  Document,
  Transmission,
  Archive,
  Device,
  DeviceEvent,
  Command,
  Notification,
  Log,
};
