const { Op } = require('sequelize');
const { randomUUID } = require('node:crypto');
const { eligibleRecipient } = require('../utils/sms');
const { getSmsConfig, createHttpSmsClient, SmsProviderError } = require('./httpSms');
const error = (message, status = 409) => Object.assign(new Error(message), { status });
const plain = row => row?.get ? row.get({ plain: true }) : row;
const sameDate = (a, b) => (a ? new Date(a).getTime() : null) === (b ? new Date(b).getTime() : null);
const createSmsOutboxService = ({ DocumentModel, SmsNotificationModel, config = getSmsConfig,
  provider = createHttpSmsClient(), now = () => new Date(), notify = () => {}, spacingMs, pollIntervalMs }) => {
  const db = DocumentModel?.sequelize;
  let dispatchTimer, pollTimer, wakeTimer, wakeAt = Infinity, dispatchBusy = false, dispatchPending = false, pollingBusy = false;
  const currentRecipient = doc => eligibleRecipient(plain(doc));
  const changed = () => notify(['senderNotifications']);
  const workerError = () => console.error('SMS worker check failed; pending outcomes retained.');
  const wake = (delayMs = 0) => {
    if (!dispatchTimer || !config().ready) return;
    const delay = Math.max(0, Number(delayMs) || 0);
    if (dispatchBusy && delay === 0) { dispatchPending = true; return; }
    const target = Date.now() + delay;
    if (wakeTimer && wakeAt <= target) return;
    if (wakeTimer) clearTimeout(wakeTimer);
    wakeAt = target;
    wakeTimer = setTimeout(() => {
      wakeTimer = null; wakeAt = Infinity;
      dispatchTick().catch(workerError);
    }, delay);
    wakeTimer.unref();
  };
  const requeue = async (id, authorize) => {
    if (!config().ready) throw error('SMS is paused. Configure and enable httpSMS before queueing a message.');
    const snapshot = await SmsNotificationModel.findByPk(id);
    if (!snapshot) throw error('SMS notification not found.', 404);
    const result = await db.transaction(async transaction => {
      // Every mutation uses document -> outbox lock order, including preference changes.
      const doc = await DocumentModel.findByPk(snapshot.documentId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!doc || !await authorize(doc.id, transaction)) throw error('Document not found or not visible to your office.', 404);
      const row = await SmsNotificationModel.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!row) throw error('SMS notification not found.', 404);
      if (currentRecipient(doc) !== row.recipient) throw error('Current SMS consent or recipient does not match this message.');
      if (!['Paused', 'Failed'].includes(row.status) || !row.retryable || row.providerMessageId) throw error('This SMS cannot be resent safely. Check its delivery status.');
      if (row.attempts >= 5) throw error('This SMS has reached its five-attempt limit.', 429);
      if (row.expiresAt <= now()) throw error('This SMS has expired. Create a new document update instead.');
      if (row.lastAttemptAt && now() - row.lastAttemptAt < 60000) throw error('Wait one minute before retrying this SMS.', 429);
      await row.update({ status: 'Queued', errorMessage: '', nextPollAt: null }, { transaction });
      return plain(row);
    });
    changed(); wake(); return result;
  };
  const claim = async (id) => db.transaction(async transaction => {
    // Serializes dispatch admission across backend processes without holding a lock during HTTP.
    await db.query("SELECT pg_advisory_xact_lock(hashtext('digipath-http-sms-dispatch'))", { transaction });
    const last = await SmsNotificationModel.findOne({
      where: { lastAttemptAt: { [Op.ne]: null } },
      order: [['lastAttemptAt', 'DESC']],
      transaction,
    });
    const minSpacing = spacingMs ?? config().minIntervalMs ?? 6000;
    const remaining = last?.lastAttemptAt ? minSpacing - (now() - last.lastAttemptAt) : 0;
    if (remaining > 0) return { waitMs: remaining };
    const snapshot = await SmsNotificationModel.findByPk(id, { transaction });
    if (!snapshot) return {};
    const doc = await DocumentModel.findByPk(snapshot.documentId, { transaction, lock: transaction.LOCK.UPDATE });
    const row = await SmsNotificationModel.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!row || row.status !== 'Queued') return {};
    if (!doc || currentRecipient(doc) !== row.recipient) {
      await row.update({ status: 'Cancelled', retryable: false, errorMessage: 'Current SMS consent or recipient changed.' }, { transaction });
      return { skipped: true };
    }
    if (row.expiresAt <= now() || row.attempts >= 5) {
      await row.update({ status: 'Expired', retryable: false }, { transaction });
      return { skipped: true };
    }
    const cfg = config();
    if (!cfg.ready) return {};
    await row.update({ status: 'Sending', attempts: row.attempts + 1,
      requestId: randomUUID(), senderNumber: cfg.from, sim: cfg.sim,
      lastAttemptAt: now(), nextPollAt: new Date(now().getTime() + 60000), retryable: false, errorMessage: '' }, { transaction });
    return { notification: plain(row) };
  });
  const saveOutcome = async (notification, updates) => {
    const allowed = updates.status === 'Accepted' || updates.status === 'Unknown'
      ? ['Sending', 'Unknown', 'Accepted'] : ['Sending', 'Unknown', 'Accepted', 'Sent'];
    const [affected] = await SmsNotificationModel.update(updates, { where: { id: notification.id, requestId: notification.requestId,
      status: { [Op.in]: allowed } } });
    const visibleChanged = updates.status !== notification.status
      || (updates.errorMessage ?? '') !== (notification.errorMessage || '')
      || (updates.sentAt !== undefined && !sameDate(updates.sentAt, notification.sentAt))
      || (updates.deliveredAt !== undefined && !sameDate(updates.deliveredAt, notification.deliveredAt));
    if (affected > 0 && visibleChanged) changed();
  };
  const nextPollDelay = (status, notification) => {
    if (status === 'Unknown') return 60000;
    if (pollIntervalMs !== undefined) return pollIntervalMs;
    const age = now() - new Date(notification?.lastAttemptAt || notification?.createdAt || now());
    if (age < 60000) return 5000;
    if (age < 300000) return 15000;
    return 60000;
  };
  const outcome = (result, notification) => ({ ...result, retryable: false,
    nextPollAt: ['Accepted', 'Sent', 'Unknown'].includes(result.status)
      ? new Date(now().getTime() + nextPollDelay(result.status, notification)) : null });
  const dispatchOne = async id => {
    const claimed = await claim(id);
    if (claimed.skipped) { changed(); return { status: 'skipped' }; }
    if (claimed.waitMs) return { status: 'paced', waitMs: claimed.waitMs };
    const { notification } = claimed;
    if (!notification) return { status: 'idle' };
    changed();
    let result;
    try { result = await provider.send(notification, { ...config(), from: notification.senderNumber, sim: notification.sim }); }
    catch (failure) {
      const retryable = failure instanceof SmsProviderError && failure.retryable;
      const preflight = retryable && failure.preflight === true;
      result = { status: retryable ? 'Failed' : 'Unknown', retryable,
        ...(preflight ? { lastAttemptAt: null } : {}),
        errorMessage: failure instanceof SmsProviderError ? failure.message : 'SMS delivery is unconfirmed. Check status before retrying.',
        nextPollAt: retryable ? null : new Date(now().getTime() + 60000) };
      await saveOutcome(notification, result); return { status: 'dispatched' };
    }
    // A DB failure after provider acceptance leaves Sending; never make it retryable.
    await saveOutcome(notification, outcome(result, notification));
    return { status: 'dispatched' };
  };
  const dispatch = async id => (await dispatchOne(id)).status === 'dispatched';
  const reconcile = async notification => {
    if (!notification.requestId) return;
    const cfg = { ...config(), from: notification.senderNumber, sim: notification.sim };
    try {
      const result = await provider.reconcile(notification, cfg);
      if (result) await saveOutcome(notification, outcome(result, notification));
      else await saveOutcome(notification, { status: 'Unknown', retryable: false,
        errorMessage: 'No unique provider result was found. Delivery remains unconfirmed; resending is blocked.',
        nextPollAt: new Date(now().getTime() + 60000) });
    } catch {
      // Reading status cannot establish failure to send. Keep the last confirmed state.
      const [affected] = await SmsNotificationModel.update({ nextPollAt: new Date(now().getTime() + 60000),
        errorMessage: 'Provider status is temporarily unavailable. No SMS was resubmitted.' }, {
        where: { id: notification.id, requestId: notification.requestId, status: notification.status },
      });
      if (affected > 0) changed();
    }
  };
  const pollTick = async () => {
    if (pollingBusy || !config().ready) return;
    pollingBusy = true;
    try {
      const [expired] = await SmsNotificationModel.update({ status: 'Expired', retryable: false }, {
        where: { expiresAt: { [Op.lte]: now() }, status: { [Op.in]: ['Queued', 'Paused'] } },
      });
      const [interrupted] = await SmsNotificationModel.update({ status: 'Unknown', retryable: false,
        errorMessage: 'An interrupted send needs provider reconciliation. Resending is blocked.' }, {
        where: { status: 'Sending', lastAttemptAt: { [Op.lte]: new Date(now().getTime() - 60000) } },
      });
      let updated = expired + interrupted;
      const polling = await SmsNotificationModel.findAll({ where: {
        status: { [Op.in]: ['Accepted', 'Sent', 'Unknown'] }, nextPollAt: { [Op.lte]: now() },
      }, order: [['nextPollAt', 'ASC']], limit: 5 });
      await Promise.allSettled(polling.map(async row => {
        const item = plain(row);
        if (item.expiresAt <= now()) {
          const [affected] = await SmsNotificationModel.update({ nextPollAt: null, errorMessage: item.status === 'Sent' ? '' : 'Delivery remains unconfirmed after the tracking window. Resending is blocked.' }, { where: { id: item.id, requestId: item.requestId } });
          updated += affected;
        } else await reconcile(item);
      }));
      if (updated > 0) changed();
    } finally { pollingBusy = false; }
  };
  const dispatchTick = async () => {
    if (dispatchBusy || !config().ready) return;
    dispatchBusy = true;
    let paced = false;
    try {
      for (let i = 0; i < 10; i++) {
        const next = await SmsNotificationModel.findOne({ where: { status: 'Queued' }, order: [['sequence', 'ASC']] });
        if (!next) break;
        const step = await dispatchOne(next.id);
        if (step.status === 'skipped') continue;
        if (step.status === 'paced') { paced = true; wake(step.waitMs + 5); break; }
        break;
      }
    } finally {
      dispatchBusy = false;
      if (dispatchPending) { dispatchPending = false; if (!paced) wake(0); }
    }
  };
  const tick = async () => { await Promise.all([dispatchTick(), pollTick()]); };
  return {
    requeue, dispatch, reconcile, tick, dispatchTick, pollTick, wake,
    start() {
      if (dispatchTimer || !config().ready) return;
      if (typeof provider.verifyPhone === 'function') provider.verifyPhone(config()).catch(() => {});
      // A slow historical status GET must never hold up a new registration's POST.
      dispatchTimer = setInterval(() => dispatchTick().catch(workerError), 5000);
      pollTimer = setInterval(() => pollTick().catch(workerError), 2500);
      dispatchTimer.unref(); pollTimer.unref();
      dispatchTick().catch(workerError);
    },
    stop() {
      clearInterval(dispatchTimer); clearInterval(pollTimer); clearTimeout(wakeTimer);
      dispatchTimer = pollTimer = wakeTimer = null; wakeAt = Infinity; dispatchPending = false;
    },
  };
};
const serializeSms = row => {
  const item = plain(row);
  const eligibleToRetry = ['Paused', 'Failed'].includes(item.status) && item.retryable && !item.providerMessageId
    && item.attempts < 5 && new Date(item.expiresAt) > new Date();
  const lastAttemptMs = item.lastAttemptAt ? new Date(item.lastAttemptAt).getTime() : null;
  const coolingDown = eligibleToRetry && lastAttemptMs !== null && Date.now() - lastAttemptMs < 60000;
  return { id: item.id, documentId: item.documentId, trackingNumber: item.trackingNumber,
    channel: 'sms', provider: 'httpsms', eventType: item.eventType, recipient: item.recipient,
    subject: item.subject, message: item.message, status: item.status, errorMessage: item.errorMessage || '',
    createdAt: item.createdAt, sentAt: item.sentAt, deliveredAt: item.deliveredAt,
    canRetry: eligibleToRetry && !coolingDown,
    retryAfterAt: coolingDown ? new Date(lastAttemptMs + 60000).toISOString() : null,
    metadata: { deliveryAttempts: item.attempts } };
};
module.exports = { createSmsOutboxService, serializeSms };
