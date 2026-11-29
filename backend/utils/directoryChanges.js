const { asyncHandler } = require('./helpers');
const { withModelTransaction } = require('./transactionContext');
const { broadcastDataInvalidate } = require('./realtime');

const directoryMutation = (Model, collection, work) => asyncHandler(async (req, res) => {
  const result = await withModelTransaction(Model._Model, transaction => work(req, transaction));
  broadcastDataInvalidate([collection, 'logs']);
  res.json(result);
});

module.exports = { directoryMutation };
