const decisionRank = { direct: 0, approval: 1, signature: 2 };

export function getRegistrationMayorRequirement(type, requestedAction) {
  const configured = type?.mayorRequirement || (type?.requiresMayorApproval ? 'signature' : 'direct');
  return decisionRank[requestedAction] > decisionRank[configured] ? requestedAction : configured;
}

export function getRegistrationRouteHint({ origin, destination, mayor, mayorName, requirement }) {
  if (!destination) return '';
  const local = destination === origin;
  if (requirement === 'approval' || requirement === 'signature') {
    if (origin === mayor) {
      return local
        ? `Confirm local receipt before recording the Mayor’s ${requirement}.`
        : `Record the Mayor’s ${requirement} before sending this document.`;
    }
    return destination === mayor
      ? `The Mayor must record ${requirement} after receipt.`
      : `Goes to ${mayorName} for ${requirement} before delivery to the destination office.`;
  }
  return local ? 'Receiving staff must confirm receipt at this office.' : '';
}

export function describeRegisteredRoute(document, officeName) {
  if (!document) return '';
  if (document.status === 'In Transit') {
    const destination = officeName(document.destinationOfficeId);
    const finalOffice = document.requiredDestinationOfficeId;
    return finalOffice && document.destinationOfficeId !== finalOffice
      ? `Sent to ${destination}. Destination office: ${officeName(finalOffice)}.`
      : `Sent to ${destination} for receipt.`;
  }
  if (document.localReceiptRequired && !document.localReceiptConfirmed) {
    return `Awaiting receipt at ${officeName(document.currentOfficeId)}.`;
  }
  if (['approval', 'signature'].includes(document.mayorRequirement) && !document.mayorApprovalCleared) {
    return `Awaiting Mayor ${document.mayorRequirement} at ${officeName(document.currentOfficeId)}.`;
  }
  return `Registered at ${officeName(document.currentOfficeId)}.`;
}
