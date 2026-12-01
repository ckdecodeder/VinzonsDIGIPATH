import RegistrationFields from '../components/RegistrationFields';
import RegistrationAttachment from '../components/RegistrationAttachment';
import { fileToRegistrationAttachment } from '../utils/registrationAttachment';
import { getDocumentHandoff } from '../utils/documentHandoff';
import { focusFormError } from '../utils/formAccessibility';
import { createSubmissionGate } from '../utils/submissionGate';
import React, { useId, useRef, useState } from 'react';
import ModalOverlay from '../components/ModalOverlay';
import formatBadgeCount from '../utils/formatBadgeCount';
import {
  Inbox,
  Send,
  FileText,
  Clock,
  CheckCircle2,
  ArrowRight,
  X,
  AlertCircle,
  ScanLine,
  User,
} from 'lucide-react';
import {
  offices as defaultOffices,
  documentTypes as defaultDocumentTypes,
} from '../data/mockData';
import { compareOldest } from '../utils/sorting';
import { validateRequiredFields, clearFieldError } from '../utils/formValidation';
import { validateSmsContact } from '../utils/smsValidation';
import { manilaDate, matchesReceptionQueue } from '../utils/documentQueue';
import { canReturnToSender, localReceiptPending } from '../utils/documentActionRules';
import { findMayorsOfficeId } from '../utils/userRoles';

const ReceptionistDashboard = ({
  dataStates = {},
  documents,
  transmissions = [],
  offices = defaultOffices,
  documentTypes = defaultDocumentTypes,
  currentUser,
  onAddDocument,
  onNavigate,
  onOpenDocument,
  onNotify,
  onReturnToSender,
}) => {
  const formId = useId();
  const [activeTab, setActiveTab] = useState('overview');
  const [incomingFilter, setIncomingFilter] = useState('All');
  const [showReceiveForm, setShowReceiveForm] = useState(false);
  const [attachmentFile, setAttachmentFile] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [returningDocumentId, setReturningDocumentId] = useState('');
  const receiveSubmitGate = useRef(null);
  if (!receiveSubmitGate.current) receiveSubmitGate.current = createSubmissionGate(setIsSubmitting);

  const mayorsOfficeId = findMayorsOfficeId(offices);

  const getEmptyReceiveForm = () => ({
    subject: '',
    documentDirection: 'Incoming',
    documentTypeId: documentTypes[0]?.id || 'DT-001',
    documentTypeOther: '',
    status: 'Received',
    priorityLevel: 'normal',
    dateReceived: manilaDate(),
    originOfficeId: currentUser?.officeId || 'OFF-001',
    currentOfficeId: currentUser?.officeId || '',
    destinationOfficeId: '',
    originOfficeOther: '',
    senderName: '',
    senderContact: '',
    senderEmail: '',
    notifySender: true,
    senderNotificationConsent: true,
    senderNotificationChannels: ['sms'],
    remarks: '',
    scannedText: '',
  });

  const [receiveForm, setReceiveForm] = useState(getEmptyReceiveForm);

  const [receiveFormErrors, setReceiveFormErrors] = useState({});
  const [receiveFormErrorSummary, setReceiveFormErrorSummary] = useState('');

  const incomingDocuments = documents.filter(d => d.documentDirection === 'Incoming');
  const getWorkflowStatus = (doc) => {
    if (doc?.status === 'For Signature') return 'For Signing';
    if (doc?.status === 'Acknoweledged') return 'Acknowledged';
    return doc?.status || 'Received';
  };

  const receptionQueueOptions = { mayorsOfficeId, transmissions };
  const todayDocs = incomingDocuments.filter(doc => matchesReceptionQueue(doc, 'Received Today', receptionQueueOptions));
  const forwardedToMayorDocs = incomingDocuments.filter(doc => matchesReceptionQueue(doc, 'Sent to Mayor', receptionQueueOptions));
  const filteredIncomingDocuments = incomingDocuments.filter(doc => matchesReceptionQueue(doc, incomingFilter, receptionQueueOptions));
  const pendingDocuments = [...incomingDocuments]
    .filter(doc => matchesReceptionQueue(doc, 'Pending', receptionQueueOptions))
    .sort((a, b) => compareOldest(a, b, ['createdAt', 'dateReceived', 'updatedAt']));
  const rejectedDocs = incomingDocuments.filter(d => ['Rejected', 'Returned to Sender'].includes(d.intakeStatus)
    && Boolean(currentUser?.officeId)
    && d.currentOfficeId === currentUser.officeId
    && getWorkflowStatus(d) !== 'In Transit'
    && !(d.sendHistory || []).some(e => e.active)
    && !transmissions.some(t => t.documentId === d.id && !t.receivedBy));
  const isAwaitingOfficeReceipt = (doc) => Boolean(currentUser?.officeId) && (
    transmissions.some(t => t.documentId === doc.id && t.toOfficeId === currentUser.officeId && !t.receivedBy)
    || (localReceiptPending(doc) && doc.currentOfficeId === currentUser.officeId)
  );
  const officeDeliveries = (currentUser?.officeId ? documents.filter(d => d.documentDirection === 'Outgoing'
    && getWorkflowStatus(d) !== 'Archived'
    && getWorkflowStatus(d) !== 'Completed'
    && (isAwaitingOfficeReceipt(d) || (
      d.currentOfficeId === currentUser.officeId
      && getWorkflowStatus(d) !== 'In Transit'
      && !(d.sendHistory || []).some(e => e.active)
      && !transmissions.some(t => t.documentId === d.id && !t.receivedBy)
    ))) : [])
    .sort((a, b) => Number(isAwaitingOfficeReceipt(b)) - Number(isAwaitingOfficeReceipt(a))
      || compareOldest(a, b, ['createdAt', 'dateReceived', 'updatedAt']));
  const awaitingOfficeReceiptCount = officeDeliveries.filter(isAwaitingOfficeReceipt).length;
  const openIncoming = (filter) => {
    setIncomingFilter(filter);
    setActiveTab('incoming');
  };

  const statCards = [
    {
      label: 'Received Today',
      value: todayDocs.length,
      icon: <Inbox size={26} />,
      color: 'blue',
      onClick: () => openIncoming('Received Today'),
    },
    {
      label: 'Sent to Mayor',
      value: forwardedToMayorDocs.length,
      ready: dataStates.transmissions?.status === 'ready' && dataStates.offices?.status === 'ready',
      icon: <Send size={26} />,
      color: 'purple',
      onClick: () => openIncoming('Sent to Mayor'),
    },
    {
      label: 'Pending workflow',
      value: pendingDocuments.length,
      icon: <Clock size={26} />,
      color: 'amber',
      onClick: () => setActiveTab('routing'),
    },
    {
      label: 'Total incoming',
      value: incomingDocuments.length,
      icon: <FileText size={26} />,
      color: 'purple',
      onClick: () => openIncoming('All'),
    },
  ];

  const getDocTypeName = (typeId) => {
    const docType = documentTypes.find(d => d.id === typeId);
    return docType ? docType.category : 'Unknown';
  };
  const openDocumentInterface = (doc) => {
    if (onOpenDocument) {
      onOpenDocument(doc.id);
      return;
    }
    onNavigate('documents');
  };
  const handleReturnToSenderClick = async (docId) => {
    if (returningDocumentId || !onReturnToSender) return;
    setReturningDocumentId(docId);
    try { await onReturnToSender(docId); }
    catch { /* Shared save handler displays API errors. */ }
    finally { setReturningDocumentId(''); }
  };
  const handleKeyboardOpen = (event, action) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      action();
    }
  };
  const isOtherDocumentType = (typeId) => {
    const docType = documentTypes.find(d => d.id === typeId);
    return docType?.category?.toLowerCase().includes('other');
  };
  const getDocumentPendingReason = (doc) => {
    const lookupOffice = id => offices.find(office => office.id === id)?.name || 'Unknown Office';
    const { holder, heading, note, waiting } = getDocumentHandoff(doc, transmissions, currentUser?.officeId, lookupOffice);
    const facts = [heading];
    if (heading !== `Held by ${holder}`) facts.push(`Recorded holder: ${holder}`);
    if (waiting.length) facts.push(`Awaiting receipt: ${waiting.join(', ')}`);
    if (note) facts.push(note);
    return facts.join(' · ');
  };

  const selectedDocumentTypeId = documentTypes.some(type => type.id === receiveForm.documentTypeId) ? receiveForm.documentTypeId : '';
  const handleContactBlur = () => {
    const phoneError = validateSmsContact(receiveForm.senderContact, receiveForm.notifySender);
    setReceiveFormErrors(prev => (phoneError ? { ...prev, senderContact: phoneError } : clearFieldError(prev, 'senderContact')));
  };
  const handleReceive = (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    return receiveSubmitGate.current(async () => {
      const validation = validateRequiredFields([
        { key: 'documentTypeId', label: 'Document type', value: selectedDocumentTypeId },
        { key: 'destinationOfficeId', label: 'Destination office', value: offices.find(office => office.id === receiveForm.destinationOfficeId)?.id },
        { key: 'subject', label: 'Document subject', value: receiveForm.subject },
        { key: 'senderName', label: 'Sender name', value: receiveForm.senderName },
        {
          key: 'documentTypeOther',
          label: 'Specify document type',
          value: receiveForm.documentTypeOther,
          when: isOtherDocumentType(receiveForm.documentTypeId),
        },
        {
          key: 'attachmentFile',
          label: 'Scanned file attachment',
          value: attachmentFile?.name || '',
        },
      ]);
      const phoneError = validateSmsContact(receiveForm.senderContact, receiveForm.notifySender);
      if (!validation.isValid || phoneError) {
        setReceiveFormErrors(phoneError ? { ...validation.errors, senderContact: phoneError } : validation.errors);
        setReceiveFormErrorSummary([validation.summary, phoneError].filter(Boolean).join(' '));
        focusFormError(form);
        return;
      }
      setReceiveFormErrors({});
      setReceiveFormErrorSummary('');

      try {
        const newFiles = attachmentFile ? [await fileToRegistrationAttachment(attachmentFile, currentUser?.id)] : [];
        const newDoc = {
          ...receiveForm,
          documentDirection: 'Incoming',
          documentTypeOther: isOtherDocumentType(receiveForm.documentTypeId) ? receiveForm.documentTypeOther.trim() : '',
          originOfficeOther: receiveForm.originOfficeOther.trim(),
          status: 'Received',
          originOfficeId: currentUser?.officeId || 'OFF-001',
          currentOfficeId: currentUser?.officeId || '',
          senderEmail: '',
          senderNotificationChannels: receiveForm.notifySender && (receiveForm.senderContact || '').trim() ? ['sms'] : [],
          scannedFiles: newFiles,
          scannedImageUrl: newFiles[0]?.dataUrl || '',
          intakeStatus: 'Approved',
        };
        await onAddDocument(newDoc);
        setShowReceiveForm(false);
        setAttachmentFile(null);
        setReceiveForm(getEmptyReceiveForm());
      } catch (error) {
        setReceiveFormErrorSummary(error?.message || 'Unable to register the document. Please retry.');
        focusFormError(form);
      }
    });
  };

  // FIFO external queue
  const recentIncoming = [...incomingDocuments]
    .filter(d => d.documentDirection === 'Incoming')
    .sort((a, b) => compareOldest(a, b, ['createdAt', 'dateReceived', 'updatedAt']))
    .slice(0, 4);

  return (
    <div className="receptionist-dashboard">
      <div className="page-header">
        <div className="page-header-left">
          <h1>Receptionist Dashboard</h1>
          <p>Register, route, and track incoming documents</p>
        </div>
        <div className="page-header-actions">
          <button type="button" className="btn btn-secondary" onClick={() => { setAttachmentFile(null); setShowReceiveForm(true); }}>
            <Inbox size={18} /> Register
          </button>
        </div>
      </div>

      <div className="receptionist-hero">
        <button
          type="button"
          className="receptionist-scan-cta"
          onClick={() => onNavigate('scan-documents')}
        >
          <div className="receptionist-scan-cta-content">
            <div className="receptionist-scan-cta-icon">
              <ScanLine size={28} />
            </div>
            <div>
              <h3>Quick Scan Intake</h3>
              <p>Scan a document, review its details, then register it</p>
            </div>
          </div>
          <ArrowRight size={22} className="receptionist-scan-cta-arrow" />
        </button>

        <div className="stats-grid receptionist-stats">
          {statCards.map((stat, i) => (
            <button
              type="button"
              key={i}
              className={`stat-card ${stat.color}`}
              disabled={dataStates.documents?.status !== 'ready' || stat.ready === false}
              onClick={stat.onClick}
              title={`Open ${stat.label}`}
              style={{ textAlign: 'left' }}
            >
              <div className={`stat-icon ${stat.color}`}>{stat.icon}</div>
              <div className="stat-info">
                <p className="stat-label">{stat.label}</p>
                <p className="stat-value">{dataStates.documents?.status === 'ready' && stat.ready !== false ? stat.value : '—'}</p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {(rejectedDocs.length > 0 || awaitingOfficeReceiptCount > 0) && (
        <div className="receptionist-notices">
          {rejectedDocs.length > 0 && (
            <section className="card archive-review">
              <div className="card-header" style={{ marginBottom: 0 }}>
                <h3 className="card-title">Corrections awaiting Reception ({rejectedDocs.length})</h3>
              </div>
              <div className="receptionist-notice-chips">
                {rejectedDocs.map(doc => (
                  <button type="button" className="attachment-link" key={doc.id} onClick={() => openDocumentInterface(doc)}>
                    {doc.trackingNumber} · {doc.subject}
                  </button>
                ))}
              </div>
            </section>
          )}
          {awaitingOfficeReceiptCount > 0 && (
            <section className="card receptionist-delivery-banner">
              <div>
                <strong>{awaitingOfficeReceiptCount} office {awaitingOfficeReceiptCount === 1 ? 'delivery' : 'deliveries'} awaiting your receipt</strong>
                <p>Confirm receipt so these outgoing documents can continue routing or be completed.</p>
              </div>
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => setActiveTab('office-deliveries')}>
                Review deliveries
              </button>
            </section>
          )}
        </div>
      )}

      <div className="tab-bar receptionist-tabs">
        <button type="button" className={`tab-btn ${activeTab === 'overview' ? 'active' : ''}`} onClick={() => setActiveTab('overview')}>Overview</button>
        <button type="button" className={`tab-btn ${activeTab === 'incoming' ? 'active' : ''}`} onClick={() => openIncoming('All')}>Incoming Docs</button>
        <button type="button" className={`tab-btn ${activeTab === 'routing' ? 'active' : ''}`} onClick={() => setActiveTab('routing')}>Pending workflow</button>
        {officeDeliveries.length > 0 && (
          <button type="button" className={`tab-btn ${activeTab === 'office-deliveries' ? 'active' : ''}`} onClick={() => setActiveTab('office-deliveries')}>
            Office Deliveries ({officeDeliveries.length})
          </button>
        )}
      </div>

      <div className="receptionist-dashboard-body">
      {activeTab === 'overview' && (
        <div className="grid-2 receptionist-overview">
          {/* Recent Incoming */}
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Recent Incoming Documents</h3>
              <span className="card-header-spacer" aria-hidden="true" />
            </div>
            <div className="activity-list">
              {recentIncoming.map(doc => {
                return (
                  <div
                    key={doc.id}
                    className="activity-item clickable-row"
                    role="button"
                    tabIndex={0}
                    onClick={() => openDocumentInterface(doc)}
                    onKeyDown={(event) => handleKeyboardOpen(event, () => openDocumentInterface(doc))}
                    title="Open document details"
                  >
                    <div className={`activity-dot ${getWorkflowStatus(doc) === 'Received' ? 'blue' : getWorkflowStatus(doc) === 'In Transit' ? 'amber' : 'green'}`}></div>
                    <div className="activity-item-body">
                      <p className="activity-text"><strong>{doc.subject}</strong></p>
                      <div className="activity-badges">
                        <span className={`status-badge status-${getWorkflowStatus(doc).toLowerCase().replace(/\s+/g, '-')}`}>
                          {getWorkflowStatus(doc)}
                        </span>
                      </div>
                      <div className="activity-subline">
                        <span className="activity-tracking">{doc.trackingNumber}</span>
                        {doc.senderName && (
                          <span className="activity-sender">
                            <User size={10} />{doc.senderName}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pending Documents */}
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Pending workflow</h3>
              <span className="nav-badge">{formatBadgeCount(pendingDocuments.length)}</span>
            </div>
            {pendingDocuments.length > 0 ? (
              <div className="activity-list">
                {pendingDocuments.slice(0, 4).map(doc => {
                  return (
                    <div
                      key={doc.id}
                      className="activity-item clickable-row"
                      role="button"
                      tabIndex={0}
                      onClick={() => openDocumentInterface(doc)}
                      onKeyDown={(event) => handleKeyboardOpen(event, () => openDocumentInterface(doc))}
                      title="Open document details"
                    >
                      <div className="activity-dot amber"></div>
                      <div className="activity-item-body">
                        <p className="activity-text">
                          <strong>{doc.subject || 'Document'}</strong>
                        </p>
                        <div className="activity-badges">
                          <span className={`status-badge status-${getWorkflowStatus(doc).toLowerCase().replace(/\s+/g, '-')}`}>
                            {getWorkflowStatus(doc)}
                          </span>
                          {(doc.intakeStatus || 'Approved') !== 'Approved' && (
                            <span className="status-badge status-in-transit">
                              {doc.intakeStatus}
                            </span>
                          )}
                        </div>
                        <div className="activity-subline activity-time">
                          <Clock size={10} /> {getDocumentPendingReason(doc) || 'Pending next workflow update.'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="empty-state">
                <CheckCircle2 size={28} style={{ color: 'var(--success)', marginBottom: '0.5rem' }} />
                <h3>All clear!</h3>
                <p>No pending documents</p>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'incoming' && (
        <div className="receptionist-tab-panel table-container">
          <div className="card-header">
            <h2 className="card-title">{incomingFilter === 'All' ? 'Incoming documents' : incomingFilter} ({filteredIncomingDocuments.length})</h2>
            {incomingFilter !== 'All' && <button type="button" className="btn btn-sm btn-secondary" onClick={() => openIncoming('All')}>Show all incoming</button>}
          </div>
          <table>
            <thead>
              <tr>
                <th>Tracking #</th>
                <th>Subject</th>
                <th>Type</th>
                <th>Sender</th>
                <th>Status</th>
                <th>Current Office</th>
                <th>Date Received</th>
                <th>Workflow Note</th>
              </tr>
            </thead>
            <tbody>
              {filteredIncomingDocuments.map(doc => {
                return (
                  <tr
                    key={doc.id}
                    className="clickable-row"
                    onClick={() => openDocumentInterface(doc)}
                    title="Open document details"
                  >
                    <td><span className="td-mono">{doc.trackingNumber}</span></td>
                    <td className="td-primary">{doc.subject} <button type="button" className="btn btn-sm btn-secondary" aria-label={`Open ${doc.subject || doc.trackingNumber || 'document'}`} onClick={(event) => { event.stopPropagation(); openDocumentInterface(doc); }}>Open</button></td>
                    <td>{getDocTypeName(doc.documentTypeId)}</td>
                    <td style={{ fontSize: '0.8rem' }}>{doc.senderName || '—'}</td>
                    <td>
                      <span className={`status-badge status-${getWorkflowStatus(doc).toLowerCase().replace(/\s+/g, '-')}`}>
                        {getWorkflowStatus(doc)}
                      </span>
                    </td>
                    <td>{offices.find((office) => office.id === doc.currentOfficeId)?.name || 'Location pending'}</td>
                    <td style={{ color: 'var(--text-muted)' }}>{manilaDate(doc.dateReceived || '') || '—'}</td>
                    <td><span className="workflow-explanation">{getDocumentPendingReason(doc)}</span></td>
                  </tr>
                );
              })}
              {!filteredIncomingDocuments.length && <tr><td colSpan="8">No documents match this view.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'routing' && (
        <div className="receptionist-tab-panel table-container">
          <table>
            <thead>
              <tr>
                <th>Tracking #</th>
                <th>Subject</th>
                <th>Current Status</th>
                <th>Pending For</th>
                <th>Date Received</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {pendingDocuments.map(doc => {
                return (
                  <tr
                    key={doc.id}
                    className="clickable-row"
                    onClick={() => openDocumentInterface(doc)}
                    title="Open document details"
                  >
                    <td><span className="td-mono">{doc.trackingNumber}</span></td>
                    <td className="td-primary">{doc?.subject || '—'} <button type="button" className="btn btn-sm btn-secondary" aria-label={`Open ${doc.subject || doc.trackingNumber || 'document'}`} onClick={(event) => { event.stopPropagation(); openDocumentInterface(doc); }}>Open</button></td>
                    <td>
                      <span className={`status-badge status-${getWorkflowStatus(doc).toLowerCase().replace(/\s+/g, '-')}`}>
                        {getWorkflowStatus(doc)}
                      </span>
                      {(doc.intakeStatus || 'Approved') !== 'Approved' && (
                        <span className="status-badge status-in-transit" style={{ marginLeft: '0.35rem' }}>
                          {doc.intakeStatus}
                        </span>
                      )}
                    </td>
                    <td><span className="workflow-explanation">{getDocumentPendingReason(doc)}</span></td>
                    <td style={{ color: 'var(--text-muted)' }}>{manilaDate(doc.dateReceived || '') || '—'}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {canReturnToSender(doc, currentUser, transmissions) && onReturnToSender && (
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary"
                          disabled={Boolean(returningDocumentId)}
                          onClick={() => handleReturnToSenderClick(doc.id)}
                        >
                          {returningDocumentId === doc.id ? 'Returning…' : 'Return to Sender'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!pendingDocuments.length && (
                <tr>
                  <td colSpan="6">
                    <div className="empty-state">
                      <CheckCircle2 size={24} />
                      <h3>No pending documents</h3>
                      <p>Completed documents are hidden from this view.</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'office-deliveries' && (
        <div className="receptionist-tab-panel table-container">
          <div className="card-header">
            <h2 className="card-title">Office deliveries for your office ({officeDeliveries.length})</h2>
          </div>
          <table>
            <thead>
              <tr>
                <th>Tracking #</th>
                <th>Subject</th>
                <th>Delivery Status</th>
                <th>Sender</th>
                <th>Date Received</th>
                <th>Workflow Note</th>
              </tr>
            </thead>
            <tbody>
              {officeDeliveries.map(doc => {
                const awaiting = isAwaitingOfficeReceipt(doc);
                return (
                  <tr
                    key={doc.id}
                    className="clickable-row"
                    onClick={() => openDocumentInterface(doc)}
                    title="Open document details"
                  >
                    <td><span className="td-mono">{doc.trackingNumber}</span></td>
                    <td className="td-primary">
                      {doc.subject || '—'}{' '}
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        aria-label={`Open ${doc.subject || doc.trackingNumber || 'document'}`}
                        onClick={(event) => { event.stopPropagation(); openDocumentInterface(doc); }}
                      >
                        Open
                      </button>
                    </td>
                    <td>
                      <span className={`status-badge ${awaiting ? 'status-in-transit' : 'status-received'}`}>
                        {awaiting ? 'Awaiting receipt' : 'Held at office'}
                      </span>
                    </td>
                    <td style={{ fontSize: '0.8rem' }}>{doc.senderName || '—'}</td>
                    <td style={{ color: 'var(--text-muted)' }}>{manilaDate(doc.dateReceived || '') || '—'}</td>
                    <td><span className="workflow-explanation">{getDocumentPendingReason(doc)}</span></td>
                  </tr>
                );
              })}
              {!officeDeliveries.length && (
                <tr>
                  <td colSpan="6">
                    <div className="empty-state">
                      <CheckCircle2 size={24} />
                      <h3>No office deliveries</h3>
                      <p>No active outgoing office deliveries are waiting for your office.</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      </div>

      {/* Receive Document Modal */}
      {showReceiveForm && (
        <ModalOverlay aria-labelledby={`${formId}-form-title`} onClose={() => { if (!isSubmitting) setShowReceiveForm(false); }}>
          <div className="modal document-form-modal document-entry-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id={`${formId}-form-title`}>Register document</h2>
              <button type="button" className="btn-icon" aria-label="Close registration form" disabled={isSubmitting} onClick={() => setShowReceiveForm(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleReceive} aria-busy={isSubmitting} noValidate>
              <div className="modal-body">
                {receiveFormErrorSummary && (
                  <div data-form-error tabIndex={-1} className="form-error-summary" role="alert">{receiveFormErrorSummary}</div>
                )}
                <RegistrationFields id={formId} values={receiveForm} errors={receiveFormErrors}
                  offices={offices} origin={currentUser?.officeId} mayor={mayorsOfficeId} documentTypes={documentTypes}
                  isOtherType={isOtherDocumentType(selectedDocumentTypeId)} showNotifySender
                  onContactBlur={handleContactBlur}
                  onChange={(field, value) => {
                    setReceiveForm(prev => ({ ...prev, [field]: value }));
                    setReceiveFormErrors(prev => {
                      const next = clearFieldError(prev, field);
                      return field === 'notifySender' && !value ? clearFieldError(next, 'senderContact') : next;
                    });
                    setReceiveFormErrorSummary('');
                  }}>
                  <RegistrationAttachment id={`${formId}-attachment`} selected={attachmentFile} error={receiveFormErrors.attachmentFile}
                    onSelect={file => {
                      setAttachmentFile(file);
                      setReceiveFormErrors(prev => clearFieldError(prev, 'attachmentFile'));
                      setReceiveFormErrorSummary('');
                    }} />
                </RegistrationFields>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowReceiveForm(false)} disabled={isSubmitting}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Registering…' : 'Register document'}
                </button>
              </div>
            </form>
          </div>
        </ModalOverlay>
      )}
    </div>
  );
};

export default ReceptionistDashboard;
