const { Op, literal } = require('sequelize');
const { createHttpError } = require('./helpers');

const documentOfficeFields = ['originOfficeId', 'intakeOfficeId', 'currentOfficeId', 'destinationOfficeId', 'lastDetectedOfficeId'];

const officeDocumentFilter = (Document, officeId) => ({
  [Op.or]: [
    ...documentOfficeFields.map(field => ({ [field]: officeId })),
    { requiredDestinationOfficeId: officeId, destinationReceiptConfirmed: { [Op.not]: true } },
    { sendQueue: { [Op.contains]: [officeId] } },
    literal(`EXISTS (SELECT 1 FROM jsonb_array_elements_text(
      CASE WHEN jsonb_typeof("routePlan") = 'array' THEN "routePlan" ELSE '[]'::jsonb END
    ) WITH ORDINALITY AS step(office, position)
      WHERE step.position > COALESCE("routeStep", -1) + 1 AND step.office = ${Document.sequelize.escape(officeId)})`),
  ],
});

const documentOfficeIds = data => [
  ...documentOfficeFields.map(field => data[field]),
  ...(data.destinationReceiptConfirmed ? [] : [data.requiredDestinationOfficeId]),
  ...(Array.isArray(data.sendQueue) ? data.sendQueue : []),
  ...(Array.isArray(data.routePlan) ? data.routePlan.slice((data.routeStep ?? -1) + 1) : []),
];

const installOfficeAssignmentLocks = ({ OfficeModel, UserModel, DeviceModel, DocumentModel, TransmissionModel }) => {
  // Directory deletion takes FOR UPDATE on the same row before checking references.
  const lockNewAssignments = async (rows, transaction, idsFor) => {
    const ids = new Set();
    for (const row of rows) {
      // Sequelize previous() only returns fields changed by this save.
      const previous = new Set(row.isNewRecord ? [] : idsFor({ ...row.dataValues, ...row.previous() }));
      for (const id of idsFor(row.dataValues)) if (id && !previous.has(id)) ids.add(id);
    }
    if (!ids.size) return;
    const offices = await OfficeModel.findAll({
      attributes: ['id'], where: { id: [...ids] }, order: [['id', 'ASC']],
      transaction, lock: transaction?.LOCK.KEY_SHARE, raw: true,
    });
    if (offices.length !== ids.size) throw createHttpError('A selected office no longer exists. Refresh and choose another office.', 409);
  };
  for (const [model, idsFor] of [
    [UserModel, row => [row.officeId]],
    [DeviceModel, row => [row.assignedTo]],
    [DocumentModel, documentOfficeIds],
    [TransmissionModel, row => [row.fromOfficeId, row.toOfficeId]],
  ]) {
    model.beforeSave((row, { transaction }) => lockNewAssignments([row], transaction, idsFor));
    model.beforeBulkCreate((rows, { transaction }) => lockNewAssignments(rows, transaction, idsFor));
  }
};

module.exports = { officeDocumentFilter, installOfficeAssignmentLocks };
