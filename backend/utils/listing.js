const { Sequelize } = require('sequelize');
const parsePagination = (query = {}) => {
  const parse = (value, fallback, max) => {
    if (value === undefined || value === '') return fallback;
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < 1 || number > max) {
      const error = new Error('Invalid page or page size'); error.status = 400; throw error;
    }
    return number;
  };
  const page = parse(query.page, 1, 1000000);
  const limit = parse(query.limit, 50, 100);
  return { page, limit, offset: (page - 1) * limit };
};
const contains = (value) => ({ $iLike: `%${String(value).trim().replace(/[\\%_]/g, '\\$&')}%` });
const andFilters = (...filters) => ({ $and: filters.filter((filter) => Object.keys(filter).length) });

// IDs are immutable, including on legacy records with missing or editable dates.
async function readCollectionBatch(model, query, { after, through }, limit, attributes) {
  for (const key of [after, through]) {
    if (key !== undefined && (typeof key !== 'string' || !key.length || key.length > 255 || key.includes('\0'))) {
      throw Object.assign(new Error('Invalid continuation key'), { status: 400 });
    }
  }
  if ((after === undefined) !== (through === undefined)) {
    throw Object.assign(new Error('Both continuation keys are required'), { status: 400 });
  }
  const lastId = through ?? (await model.findOne(query).select('id').sort({ id: -1 }).lean())?.id;
  if (lastId === undefined) return { items: [], through: null, nextAfter: null };
  const bounds = { $lte: lastId };
  if (after !== undefined) bounds.$gt = after;
  const batch = model.find(andFilters(query, { id: bounds })).sort({ id: 1 }).limit(limit + 1);
  if (attributes) batch.withAttributes(attributes);
  const rows = await batch.lean();
  const items = rows.slice(0, limit);
  return { items, through: lastId, nextAfter: rows.length > limit ? items.at(-1).id : null };
}
const documentSummaryAttributes = {
  exclude: ['scannedImageUrl', 'scannedFiles', 'scannedText', 'timeline'],
  include: [
    [Sequelize.literal('CASE WHEN jsonb_typeof("scannedFiles") = \'array\' AND jsonb_array_length("scannedFiles") > 0 THEN jsonb_array_length("scannedFiles") WHEN COALESCE("scannedImageUrl", \'\') <> \'\' THEN 1 ELSE 0 END'), 'attachmentCount'],
    [Sequelize.literal('("intakeStatus" = \'Pending Review\' AND jsonb_typeof("timeline") = \'array\' AND EXISTS (SELECT 1 FROM jsonb_array_elements("timeline") e WHERE e->>\'action\' = \'hardware_scan\') AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements("timeline") e WHERE e->>\'action\' = \'scanner_intake\'))'), 'isUnregisteredHardwareScan'],
  ],
};
module.exports = { parsePagination, contains, andFilters, readCollectionBatch, documentSummaryAttributes };
