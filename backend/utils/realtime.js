const { getRealtimeHub, registerPresenceHandler } = require('../ws/realtimeHub');

const getHub = () => getRealtimeHub();

const broadcastDeviceUpdated = (device) => {
  getHub()?.broadcastDeviceUpdated(device);
};

const broadcastCommandUpdated = (command, resultDocument = null) => {
  getHub()?.broadcastCommandUpdated(command, resultDocument);
};

const broadcastDataInvalidate = (collections = []) => {
  getHub()?.broadcastDataInvalidate(collections);
};

const pushCommandToDevice = (deviceId, command) => {
  return getHub()?.pushCommandToDevice(deviceId, command) || false;
};

const isDeviceWsConnected = (deviceId) => {
  return getHub()?.isDeviceConnected(deviceId) || false;
};

const getLatestStreamFrame = (deviceId) => {
  return getHub()?.getLatestStreamFrame(deviceId) || null;
};

const relayStreamFrame = (deviceId, frameBuffer) => {
  getHub()?.relayStreamFrame(deviceId, frameBuffer);
};

const setPresenceHandler = (handler) => {
  registerPresenceHandler(handler);
};

const revokeUser = (userId, sessionId) => {
  getHub()?.revokeUser(userId, sessionId);
};

module.exports = {
  broadcastDeviceUpdated,
  broadcastCommandUpdated,
  broadcastDataInvalidate,
  pushCommandToDevice,
  isDeviceWsConnected,
  getLatestStreamFrame,
  relayStreamFrame,
  setPresenceHandler,
  revokeUser,
};
