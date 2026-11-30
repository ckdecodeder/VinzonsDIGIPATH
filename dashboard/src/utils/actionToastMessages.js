export const getProcessActionToastMessage = (action) => {
  const messages = {
    document_resubmitted: 'Resubmitted successfully',
    action_note: 'Action added successfully',
    sign_document: 'Signed successfully',
    approve_document: 'Mayor approval recorded',
    acknowledge_document: 'Acknowledged successfully',
    complete_document: 'Processing completed',
    review_historical_receipt: 'Historical receipt recorded',
  };

  return messages[action] || 'Saved successfully';
};

export const getVerificationToastMessage = (intakeStatus) => {
  if (intakeStatus === 'Approved') return 'Approved successfully';
  if (intakeStatus === 'Rejected') return 'Rejected successfully';
  return 'Saved successfully';
};

export const getTransmissionUpdateToastMessage = (updates = {}) => {
  if (updates.receivedBy || updates.receivedAt) {
    return 'Received successfully';
  }
  return 'Updated successfully';
};
