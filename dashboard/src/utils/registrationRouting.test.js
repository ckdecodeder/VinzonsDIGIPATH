import assert from 'node:assert/strict';
import test from 'node:test';
import { describeRegisteredRoute, getRegistrationMayorRequirement, getRegistrationRouteHint } from './registrationRouting.js';

test('registration hints distinguish direct delivery, a Mayor decision and local receipt', () => {
  const route = { origin: 'reception', destination: 'treasury', mayor: 'mayor', mayorName: 'Mayor Office' };
  assert.equal(getRegistrationRouteHint({ ...route, requirement: 'direct' }), '');
  assert.match(getRegistrationRouteHint({ ...route, requirement: 'approval' }), /Mayor Office for approval/);
  assert.match(getRegistrationRouteHint({ ...route, requirement: 'signature' }), /Mayor Office for signature/);
  assert.match(getRegistrationRouteHint({ ...route, origin: 'mayor', requirement: 'signature' }), /before sending/);
  assert.match(getRegistrationRouteHint({ ...route, destination: 'reception', requirement: 'direct' }), /confirm receipt/);
  assert.equal(getRegistrationMayorRequirement({ requiresMayorApproval: true }, 'approval'), 'signature');
  assert.equal(getRegistrationMayorRequirement({ mayorRequirement: 'approval' }, 'information'), 'approval');
});

test('scanner registration reports the persisted first destination or local receipt', () => {
  const officeName = id => ({ mayor: 'Mayor Office', treasury: 'Treasury' })[id];
  assert.match(describeRegisteredRoute({ status: 'In Transit', destinationOfficeId: 'mayor', requiredDestinationOfficeId: 'treasury' }, officeName),
    /Sent to Mayor Office.*Treasury/);
  assert.match(describeRegisteredRoute({ status: 'For Signing', currentOfficeId: 'mayor', localReceiptRequired: true }, officeName),
    /Awaiting receipt at Mayor Office/);
  assert.match(describeRegisteredRoute({ status: 'For Signing', currentOfficeId: 'mayor', mayorRequirement: 'signature' }, officeName),
    /Awaiting Mayor signature/);
});
