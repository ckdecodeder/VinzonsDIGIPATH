const { setPresenceHandler, broadcastDataInvalidate } = require('../utils/realtime');
const { applyHardwareEvent } = require('../services/devicePresence');
const { setSmsNotify } = require('../models');

setSmsNotify((keys) => broadcastDataInvalidate(keys));
setPresenceHandler(async (body, eventType, deviceId, options = {}) => {
  return applyHardwareEvent(
    { ...body, deviceId: body.deviceId || body.id || deviceId },
    eventType,
    { deviceId: body.deviceId || body.id || deviceId, ip: body.ip },
    options,
  );
});
