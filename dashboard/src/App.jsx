import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Layout from './components/Layout';
import ErrorBoundary from './components/ErrorBoundary';
import AppModal from './components/AppModal';
import ActionToast from './components/ActionToast';
import {
  getProcessActionToastMessage,
  getTransmissionUpdateToastMessage,
  getVerificationToastMessage,
} from './utils/actionToastMessages';
import {
  isDocumentVisibleToUser,
  isTransmissionVisibleToUser,
} from './utils/documentScope';
import LoginPage from './pages/LoginPage';
import AdminDashboard from './pages/DashboardHome';
import OfficeList from './pages/OfficeList';
import UserList from './pages/UserList';
import DocumentTypeList from './pages/DocumentTypeList';
import ReceptionistDashboard from './pages/ReceptionistDashboard';
import ActivityLogs from './pages/ActivityLogs';
import ProfileSettings from './pages/ProfileSettings';
import {
  appDataService,
  archiveService,
  authService,
  documentService,
  documentTypeService,
  notificationService,
  officeService,
  scannerService,
  senderNotificationService,
  systemService,
  transmissionService,
  userService,
} from './api/documentService';
import { toDocumentSummary } from './api/pagination.mjs';
import { bootstrapApiBase } from './api/apiBase';
import LoadingSkeleton from './components/LoadingSkeleton';
import DataSectionStatus from './components/DataSectionStatus';
import PageShell from './components/PageShell';
import { sortNewest } from './utils/sorting';
import { confirmDocumentReceipt, receiveDocumentWithConfirmation } from './utils/receiveDocument';
import { readDismissals, dismissalKey, resolveNotificationTarget } from './utils/notificationTarget';
import { saveWorkflowAction, workflowOperationId } from './utils/workflowAction';
import { RealtimeProvider } from './context/RealtimeContext';
import { realtimeClient } from './ws/realtimeClient';

const DocumentList = lazy(() => import('./pages/DocumentList'));
const ArchiveList = lazy(() => import('./pages/ArchiveList'));
const DeviceControlPanel = lazy(() => import('./pages/DeviceControlPanel'));
const Scanner = lazy(() => import('./components/Scanner'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));

const PAGE_STORAGE_KEY = 'dp_currentPage';

const ROLE_PAGES = {
  admin: ['dashboard', 'documents', 'add-document', 'archives', 'offices', 'users', 'document-types', 'reports', 'logs', 'device-panel', 'scan-documents', 'profile-settings'],
  mayor: ['dashboard', 'documents', 'archives', 'reports', 'logs', 'profile-settings'],
  office: ['dashboard', 'documents', 'add-document', 'reports', 'logs', 'profile-settings'],
  receptionist: ['dashboard', 'scan-documents', 'documents', 'reports', 'logs', 'profile-settings'],
};

const getRoleKey = (user) => {
  if (!user?.role) return null;
  switch (user.role) {
    case 'Admin': return 'admin';
    case 'Mayor': return 'mayor';
    case 'Office': return 'office';
    case 'Receptionist': return 'receptionist';
    default: return 'receptionist';
  }
};

const resolvePageForRole = (page, role) => {
  const allowed = ROLE_PAGES[role] || ROLE_PAGES.receptionist;
  return allowed.includes(page) ? page : 'dashboard';
};

const getSavedPage = (user) => {
  const role = getRoleKey(user);
  if (!role) return 'dashboard';

  try {
    const saved = localStorage.getItem(PAGE_STORAGE_KEY);
    return resolvePageForRole(saved || 'dashboard', role);
  } catch {
    return 'dashboard';
  }
};

const readSavedSessionUser = () => {
  try {
    // Require both the session token and cached user so a tokenless reload never mounts an unauthenticated shell.
    if (!sessionStorage.getItem('dp_authToken')) return null;
    const saved = sessionStorage.getItem('dp_currentUser');
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
};

function App() {
  const [currentUser, setCurrentUser] = useState(readSavedSessionUser);
  const [currentPage, setCurrentPage] = useState(() => getSavedPage(readSavedSessionUser()));

  const getCurrentRole = () => getRoleKey(currentUser);

  const currentRole = getCurrentRole();

  const [documents, setDocuments] = useState([]);
  const [transmissions, setTransmissions] = useState([]);
  const transmissionUpdatesInFlight = useRef(new Set());
  // shortcut: uncertainty survives navigation only, add server idempotency before supporting reload recovery.
  const pendingSendAttempts = useRef(new Map());
  const workflowDrafts = useRef(new Map());
  useEffect(() => { workflowDrafts.current.clear(); }, [currentUser?.id]);
  useEffect(() => { pendingSendAttempts.current.clear(); }, [currentUser?.id]);
  const [archives, setArchives] = useState([]);
  const [device, setDevice] = useState(null);
  const [logs, setLogs] = useState([]);
  const [users, setUsers] = useState([]);
  const [offices, setOffices] = useState([]);
  const [documentTypes, setDocumentTypes] = useState([]);
  const [deviceEvents, setDeviceEvents] = useState([]);
  const [serverNotifications, setServerNotifications] = useState([]);
  const [smsRefreshVersion, setSmsRefreshVersion] = useState(0);
  const [appDialog, setAppDialog] = useState({
    open: false,
    type: 'info',
    title: '',
    message: '',
  });

  const [systemStatus, setSystemStatus] = useState({ database: 'checking' });
  const [dataError, setDataError] = useState('');
  const [sectionStates, setSectionStates] = useState({});
  const activeUserRef = useRef(currentUser?.id);
  activeUserRef.current = currentUser?.id;
  const refreshKeysRef = useRef(new Set());
  const refreshTimerRef = useRef(null);
  const [saveError, setSaveError] = useState('');
  const [hasLoadedData, setHasLoadedData] = useState(false);
  const [actionToast, setActionToast] = useState(null);
  const [documentFocusId, setDocumentFocusId] = useState('');
  const [focusedDelivery, setFocusedDelivery] = useState(null);
  const notificationRequest = useRef(0);
  const [documentFocusKey, setDocumentFocusKey] = useState(0);
  const [archiveFocus, setArchiveFocus] = useState('');
  const [documentStatusFocus, setDocumentStatusFocus] = useState('All');
  const [dismissalState, setDismissalState] = useState(() => ({
    userId: currentUser?.id, ids: readDismissals(localStorage, currentUser?.id),
  }));
  const dismissedNotifications = dismissalState.userId === currentUser?.id ? dismissalState.ids : [];
  const pageSections = appDataService.sectionsForPage(currentPage, currentUser?.role);
  const loadData = async ({ keys = pageSections, force = false } = {}) => {
    const userId = currentUser?.id;
    if (!userId) return;
    if (force) appDataService.invalidate(keys);
    const setters = {
      documents: (value) => setDocuments(sortNewest(value || [], ['createdAt', 'updatedAt', 'dateReceived'])),
      transmissions: (value) => setTransmissions(sortNewest(value || [], ['createdAt', 'updatedAt', 'receivedAt', 'transmissionDate'])),
      archives: (value) => setArchives(sortNewest(value || [], ['createdAt', 'updatedAt', 'date'])),
      device: setDevice, logs: setLogs, users: setUsers, offices: setOffices,
      documentTypes: setDocumentTypes, deviceEvents: setDeviceEvents,
      notifications: setServerNotifications,
    };
    await appDataService.load(keys, {
      onData: (key, value) => {
        if (activeUserRef.current !== userId) return;
        setters[key]?.(value);
        setHasLoadedData(true);
      },
      onState: (key, state) => {
        if (activeUserRef.current === userId) setSectionStates((prev) => ({ ...prev,
          [key]: { ...state, hasLoaded: state.status === 'ready' || prev[key]?.hasLoaded === true },
        }));
      },
    });
  };

  const refreshSystemStatus = async () => {
    const status = await systemService.getStatus();
    setSystemStatus(status);
  };

  const runMutation = async (operation, { inlineError = false } = {}) => {
    const userId = currentUser?.id;
    setSaveError('');
    try {
      return await operation();
    } catch (err) {
      if (inlineError || activeUserRef.current !== userId) throw err;
      const message = err.message || 'The requested action could not be saved.';
      setSaveError(message);
      notifyUser({
        type: 'danger',
        title: 'Action could not be saved',
        message,
      });
      throw err;
    }
  };

  const closeDialog = () => setAppDialog(prev => ({ ...prev, open: false }));

  const notifyUser = ({ type = 'info', title = 'Notice', message = '' }) => {
    setAppDialog({
      open: true,
      type,
      title,
      message,
      confirmLabel: 'OK',
      cancelLabel: '',
      onConfirm: closeDialog,
      onCancel: closeDialog,
    });
  };

  const showActionToast = useCallback((type, message = '') => {
    const defaultMessages = {
      created: 'Created successfully',
      updated: 'Updated successfully',
      saved: 'Saved successfully',
      deleted: 'Deleted successfully',
    };

    setActionToast({
      id: Date.now(),
      type,
      message: message || defaultMessages[type] || defaultMessages.saved,
    });
  }, []);

  const clearActionToast = useCallback(() => setActionToast(null), []);
  const refreshAfterMutation = (keys = ['documents', 'transmissions', 'archives', 'logs', 'notifications', 'senderNotifications']) => {
    if (keys.includes('senderNotifications')) setSmsRefreshVersion((value) => value + 1);
    const collectionKeys = keys.filter((key) => key !== 'senderNotifications');
    if (!collectionKeys.length) return;
    appDataService.invalidate(collectionKeys);
    collectionKeys.forEach((key) => refreshKeysRef.current.add(key));
    clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => {
      const visible = appDataService.sectionsForPage(currentPage, currentUser?.role);
      const affected = [...refreshKeysRef.current].filter((key) => visible.includes(key));
      refreshKeysRef.current.clear();
      loadData({ keys: affected }).catch(() => {});
    }, 120);
  };

  const upsertDocument = (savedDoc) => {
    setDocuments((prev) => sortNewest(
      [toDocumentSummary(savedDoc), ...prev.filter((item) => item.id !== savedDoc.id)],
      ['createdAt', 'updatedAt', 'dateReceived'],
    ));
  };

  const upsertTransmission = (savedTransmission) => {
    setTransmissions((prev) => sortNewest(
      [savedTransmission, ...prev.filter((item) => item.id !== savedTransmission.id)],
      ['createdAt', 'updatedAt', 'receivedAt', 'transmissionDate'],
    ));
  };

  const upsertArchive = (savedArchive) => {
    setArchives((prev) => sortNewest(
      [savedArchive, ...prev.filter((item) => item.id !== savedArchive.id)],
      ['createdAt', 'updatedAt', 'date'],
    ));
  };

  const upsertUser = (savedUser) => {
    setUsers((prev) => [savedUser, ...prev.filter((item) => item.id !== savedUser.id)]);
  };

  const upsertOffice = (savedOffice) => {
    setOffices((prev) => [savedOffice, ...prev.filter((item) => item.id !== savedOffice.id)]);
  };

  const confirmUser = ({ type = 'warning', title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel' }) => (
    new Promise(resolve => {
      const closeWith = (answer) => {
        resolve(answer);
        setAppDialog(prev => ({ ...prev, open: false }));
      };
      setAppDialog({
        open: true,
        type,
        title,
        message,
        confirmLabel,
        cancelLabel,
        onConfirm: () => closeWith(true),
        onCancel: () => closeWith(false),
      });
    })
  );

  const getUserOfficeId = () => currentUser?.officeId || 'OFF-001';
  useEffect(() => { refreshSystemStatus(); }, []);

  useEffect(() => {
    appDataService.clear();
    setSectionStates({});
    setDocuments([]); setTransmissions([]); setArchives([]); setDevice(null); setLogs([]);
    setUsers([]); setOffices([]); setDocumentTypes([]); setDeviceEvents([]);
    setServerNotifications([]); setSmsRefreshVersion(0);
    return () => { clearTimeout(refreshTimerRef.current); refreshKeysRef.current.clear(); };
  }, [currentUser?.id]);
  useEffect(() => {
    if (currentUser) loadData();
  }, [currentUser?.id, currentPage]);

  useEffect(() => {
    if (!currentUser) return undefined;

    const offDevice = realtimeClient.on('device:updated', (message) => {
      appDataService.invalidate(['device']);
      if (message.device && ['scan-documents', 'device-panel', 'dashboard'].includes(currentPage)) {
        setDevice((prev) => ({ ...(prev || {}), ...message.device }));
      }
    });
    const aliases = { 'device-events': 'deviceEvents', 'document-types': 'documentTypes', 'sender-notifications': 'senderNotifications' };

    const offInvalidate = realtimeClient.on('data:invalidate', (message) => {
      const collections = Array.isArray(message?.collections) ? message.collections : [];
      refreshAfterMutation(collections.length ? collections.map((key) => aliases[key] || key) : pageSections);
    });
    const refreshVisible = () => refreshAfterMutation([...pageSections, 'senderNotifications']);
    const offReconnect = realtimeClient.on('connection:reconnect', refreshVisible);
    window.addEventListener('dp_connection_recovered', refreshVisible);

    return () => {
      offDevice(); offInvalidate(); offReconnect();
      window.removeEventListener('dp_connection_recovered', refreshVisible);
    };
  }, [currentUser?.id, currentPage]);

  useEffect(() => {
    const userId = currentUser?.id;
    setDismissalState({ userId, ids: readDismissals(localStorage, userId) });
    notificationRequest.current++;
    setFocusedDelivery(null);
  }, [currentUser?.id]);
  useEffect(() => {
    if (dismissalState.userId && dismissalState.userId === currentUser?.id) {
      try { localStorage.setItem(dismissalKey(dismissalState.userId), JSON.stringify(dismissalState.ids)); }
      catch { /* In-memory dismissal still works if browser storage is full. */ }
    }
  }, [dismissalState, currentUser?.id]);
  useEffect(() => {
    if (currentUser && currentPage) {
      localStorage.setItem(PAGE_STORAGE_KEY, currentPage);
    }
  }, [currentPage, currentUser]);
  useEffect(() => {
    if (currentUser) {
      sessionStorage.setItem('dp_currentUser', JSON.stringify(currentUser));
    } else {
      sessionStorage.removeItem('dp_currentUser');
    }
    // Remove any legacy localStorage session so it can never auto-restore.
    localStorage.removeItem('dp_currentUser');
    localStorage.removeItem('dp_authToken');
  }, [currentUser]);

  useEffect(() => {
    const handleAuthExpired = () => {
      setCurrentUser(null);
      setCurrentPage('dashboard');
      setHasLoadedData(false);
      localStorage.removeItem(PAGE_STORAGE_KEY);
      setDataError('Your session expired. Please sign in again.');
    };

    window.addEventListener('dp_auth_expired', handleAuthExpired);
    return () => window.removeEventListener('dp_auth_expired', handleAuthExpired);
  }, []);

  const handleLogin = async (user) => {
    setDataError('');
    setCurrentUser(user);
    setCurrentPage('dashboard');
    refreshSystemStatus();
  };

  const handleLogout = async () => {
    const confirmed = await confirmUser({
      type: 'warning',
      title: 'Log out?',
      message: 'You will be signed out of DigiPath and need to sign in again to continue.',
      confirmLabel: 'Log out',
      cancelLabel: 'Stay signed in',
    });
    if (!confirmed) return;

    const confirmedByServer = await authService.logout();
    localStorage.removeItem(PAGE_STORAGE_KEY);
    setDataError(confirmedByServer ? '' : 'Signed out on this device. The server could not confirm logout for other tabs using this login.');
    setCurrentUser(null);
    setCurrentPage('dashboard');
    setHasLoadedData(false);
    setDocumentFocusId('');
    setDocumentStatusFocus('All');
  };

  const handleOpenProfile = () => {
    handleNavigate('profile-settings');
  };

  const handleUpdateProfile = async (updates) => {
    const savedUser = await runMutation(() => userService.updateProfile(updates));
    if (updates.password) {
      authService.endLocalSession();
      setDataError('Password changed. Please sign in again.');
      return savedUser;
    }
    upsertUser(savedUser);
    setCurrentUser(savedUser);
    showActionToast('updated');
    return savedUser;
  };

  const handleNavigate = (page) => {
    notificationRequest.current++;
    setArchiveFocus('');
    const nextPage = resolvePageForRole(page, currentRole);

    if (nextPage !== 'documents') {
      setDocumentFocusId('');
      setDocumentStatusFocus('All');
    } else {
      // Sidebar / plain navigate to documents shows the full list, not a focused record
      setDocumentFocusId('');
      setDocumentStatusFocus('All');
    }
    setCurrentPage(nextPage);
  };

  const handleFocusDocumentConsumed = useCallback(() => {
    setDocumentFocusId('');
  }, []);

  const handleOpenDocument = (documentId, delivery = null) => {
    notificationRequest.current++;
    setFocusedDelivery(delivery);

    if (!documentId) {
      setDocumentFocusId('');
      setDocumentStatusFocus('All');
      setCurrentPage('documents');
      return;
    }
    setDocumentStatusFocus('All');
    setDocumentFocusId(documentId);
    setDocumentFocusKey((key) => key + 1);
    setCurrentPage('documents');
  };

  const handleOpenDocumentsByStatus = (status = 'All') => {
    notificationRequest.current++;

    setDocumentFocusId('');
    setDocumentStatusFocus(status || 'All');
    setCurrentPage('documents');
  };

  const handleAddDocument = async (doc) => {
    const savedDoc = await runMutation(() => documentService.create({
      ...doc,
      originOfficeId: doc.originOfficeId || getUserOfficeId(),
      currentOfficeId: doc.currentOfficeId || doc.originOfficeId || getUserOfficeId(),
    }), { inlineError: true });
    upsertDocument(savedDoc);
    showActionToast('created');
    refreshAfterMutation();
    return savedDoc;
  };

  const handleEditDocument = async (updated, initialTransmission = null, options = {}) => {
    const userId = currentUser?.id;
    if (activeUserRef.current !== userId) return null;
    const savedDoc = await runMutation(() => documentService.update(updated), { inlineError: Boolean(options?.inlineError) });
    if (activeUserRef.current !== userId) return savedDoc;
    upsertDocument(savedDoc);
    if (initialTransmission?.toOfficeIds?.length) {
      const savedTransmission = await runMutation(() => transmissionService.create({
        ...initialTransmission,
        documentId: savedDoc.id,
      }));
      if (activeUserRef.current !== userId) return savedDoc;
      upsertTransmission(savedTransmission);
    }
    showActionToast('updated');
    refreshAfterMutation();
    return savedDoc;
  };

  const handleDeleteDocument = async (id) => {
    const confirmed = await confirmUser({
      type: 'danger',
      title: 'Delete document?',
      message: 'This removes the document record from DigiPath. Continue only if this entry is incorrect or duplicated.',
      confirmLabel: 'Delete',
    });
    if (!confirmed) return;

    await runMutation(() => documentService.delete(id));
    setDocuments((prev) => prev.filter((item) => item.id !== id));
    showActionToast('deleted');
    refreshAfterMutation();
  };

  const handleSendReconciled = (savedDoc) => {
    if (activeUserRef.current !== currentUser?.id) return;
    upsertDocument(savedDoc);
    showActionToast('saved', 'Document sent successfully');
    refreshAfterMutation();
  };

  const handleSendDocument = async (documentId, toOfficeIds = []) => {
    setSaveError('');
    let savedDoc;
    try {
      savedDoc = await documentService.send(documentId, toOfficeIds);
    } catch (error) {
      if (activeUserRef.current === currentUser?.id) refreshAfterMutation();
      throw error;
    }
    handleSendReconciled(savedDoc);
    return savedDoc;
  };

  const handleReturnToSender = async (documentId, note = '') => {
    const confirmed = await confirmUser({
      type: 'warning',
      title: 'Return to sender?',
      message: 'This marks the rejected external document as returned to the citizen sender.',
      confirmLabel: 'Return to sender',
    });
    if (!confirmed) return null;
    const savedDoc = await runMutation(() => documentService.returnToSender(documentId, note));
    upsertDocument(savedDoc);
    showActionToast('saved', 'Returned to sender');
    refreshAfterMutation();
    return savedDoc;
  };

  const handleReceiveLocal = async (doc) => {
    const userId = currentUser?.id;
    const office = offices.find(item => item.id === currentUser?.officeId);
    if (!await confirmDocumentReceipt(doc, office, confirmUser) || activeUserRef.current !== userId) return null;
    const saved = await runMutation(() => documentService.receiveLocal(doc.id));
    if (activeUserRef.current === userId) {
      upsertDocument(saved);
      showActionToast('saved', 'Received successfully');
      refreshAfterMutation();
    }
    return saved;
  };

  const handleUpdateTransmission = async (id, updates) => {
    if (transmissionUpdatesInFlight.current.has(id)) return null;
    transmissionUpdatesInFlight.current.add(id);
    try {
      let savedTransmission;
      if (updates.receivedBy) {
        const transmission = transmissions.find((item) => item.id === id);
        savedTransmission = await receiveDocumentWithConfirmation({
          transmission, currentUser, updates,
          document: documents.find((item) => item.id === transmission?.documentId),
          office: offices.find((item) => item.id === transmission?.toOfficeId),
        }, {
          confirm: confirmUser,
          save: (transmissionId, payload) => runMutation(() => transmissionService.update(transmissionId, payload)),
        });
        if (!savedTransmission) return null;
      } else {
        savedTransmission = await runMutation(() => transmissionService.update(id, updates));
      }
      upsertTransmission(savedTransmission);
      showActionToast('saved', getTransmissionUpdateToastMessage(updates));
      refreshAfterMutation();
      return savedTransmission;
    } finally {
      transmissionUpdatesInFlight.current.delete(id);
    }
  };

  const handleDeleteTransmission = async (id, officeName = '') => {
    const userId = currentUser?.id;
    const confirmed = await confirmUser({
      type: 'danger',
      title: 'Cancel pending delivery?',
      message: officeName
        ? `Cancel the unreceived delivery to ${officeName}? Any other office deliveries will stay active.`
        : 'Cancel this unreceived office delivery? Any other office deliveries will stay active.',
      confirmLabel: 'Cancel delivery',
      cancelLabel: 'Keep delivery',
    });
    if (!confirmed || activeUserRef.current !== userId) return false;
    await runMutation(() => transmissionService.delete(id));
    if (activeUserRef.current !== userId) return false;
    setTransmissions(prev => prev.filter(item => item.id !== id));
    showActionToast('saved', 'Delivery cancelled');
    refreshAfterMutation();
    return true;
  };

  const handleAddArchive = async (archive) => {
    const savedArchive = await runMutation(() => archiveService.create(archive));
    upsertArchive(savedArchive);
    showActionToast('created', 'Archived successfully');
    refreshAfterMutation();
    return savedArchive;
  };

  const handleVerifyDocument = async (documentId, intakeStatus, rejectionReason = '', operationId) => {
    const savedDoc = await runMutation(() => documentService.verify(documentId, intakeStatus, rejectionReason, operationId));
    upsertDocument(savedDoc);
    showActionToast('saved', getVerificationToastMessage(intakeStatus));
    refreshAfterMutation();
    return savedDoc;
  };

  const handleProcessDocument = async (documentId, action, note = '', operationId) => {
    const userId = currentUser?.id;
    if (action === 'complete_document') {
      const confirmed = await confirmUser({
        type: 'warning',
        title: 'Complete document processing?',
        message: 'Confirm no further routing is required. The document will move to Completed for digital archiving.',
        confirmLabel: 'Complete processing',
        cancelLabel: 'Cancel',
      });
      if (!confirmed || activeUserRef.current !== userId) return null;
    }
    const nextOperationId = operationId || workflowOperationId();
    const savedDoc = await runMutation(() => documentService.processNote(documentId, action, note, nextOperationId));
    if (activeUserRef.current !== userId) return savedDoc;
    upsertDocument(savedDoc);
    showActionToast('saved', getProcessActionToastMessage(action));
    refreshAfterMutation();
    return savedDoc;
  };

  const handleWorkflowAction = async attempt => {
    const { userId, action } = attempt;
    const assertSession = () => {
      if (!userId || activeUserRef.current !== userId) throw new Error('Sign in again to continue.');
    };
    assertSession();
    const result = await saveWorkflowAction(attempt, {
      checkOnly: attempt.state === 'check',
      save: ({ documentId, note, operationId }) => {
        if (action === 'document_rejected') return documentService.verify(documentId, 'Rejected', note.trim(), operationId);
        if (action === 'document_resubmitted') return documentService.resubmit(documentId, note.trim(), operationId);
        return documentService.processNote(documentId, action, note.trim(), operationId);
      },
      read: id => { assertSession(); return documentService.getById(id); },
    });
    assertSession();
    if (result.state === 'saved') {
      upsertDocument(result.document);
      showActionToast('saved', action === 'document_rejected'
        ? getVerificationToastMessage('Rejected') : getProcessActionToastMessage(action));
      refreshAfterMutation();
    }
    return result;
  };

  const handleArchiveDocument = documentId => {
    setArchiveFocus(documentId);
    setCurrentPage('archives');
  };

  const handleResendSenderNotification = async (notificationId) => {
    const saved = await runMutation(() => senderNotificationService.resend(notificationId), { inlineError: true });
    showActionToast('saved', 'SMS queued for delivery');
    refreshAfterMutation(['senderNotifications']);
    return saved;
  };

  const handleScanCapture = async (imageData, text, newDoc) => {
    const userId = currentUser?.id;
    if (activeUserRef.current !== userId) return null;
    const attachment = imageData ? {
      name: `${Date.now()}-scan.jpg`,
      type: 'image/jpeg',
      size: imageData.length,
      dataUrl: imageData,
      source: 'camera',
    } : null;

    const saved = await runMutation(() => scannerService.createDocument({
      document: {
        ...newDoc,
        scannedText: text,
        originOfficeId: newDoc.originOfficeId || getUserOfficeId(),
        currentOfficeId: newDoc.currentOfficeId || getUserOfficeId(),
        destinationOfficeId: newDoc.destinationOfficeId || '',
        intakeStatus: 'Approved',
        senderEmail: '',
      },
      attachment,
    }), { inlineError: true });
    if (activeUserRef.current !== userId) return saved;
    if (saved?.document) {
      upsertDocument(saved.document);
    }
    if (saved?.transmission) {
      upsertTransmission(saved.transmission);
    }
    showActionToast('created');
    refreshAfterMutation();
    return saved;
  };

  const handleAddUser = async (user) => {
    const fullName = `${user.fname || ''} ${user.lname || ''}`.trim() || user.username;
    const confirmed = await confirmUser({
      type: 'warning',
      title: 'Create new user?',
      message: `Add ${fullName} as ${user.role}? This account will be able to sign in to DigiPath.`,
      confirmLabel: 'Create user',
    });
    if (!confirmed) return null;

    const savedUser = await runMutation(() => userService.create(user));
    upsertUser(savedUser);
    showActionToast('created');
    refreshAfterMutation(['users', 'logs']);
    return savedUser;
  };

  const handleUpdateUser = async (id, updates) => {
    const existing = users.find((item) => item.id === id);
    const fullName = existing ? `${existing.fname || ''} ${existing.lname || ''}`.trim() : 'this user';
    const confirmed = await confirmUser({
      type: 'warning',
      title: 'Save user changes?',
      message: `Update the account details for ${fullName}?`,
      confirmLabel: 'Save changes',
    });
    if (!confirmed) return null;

    const savedUser = await runMutation(() => userService.update(id, updates));
    upsertUser(savedUser);
    showActionToast('updated');
    refreshAfterMutation(['users', 'logs']);
    return savedUser;
  };

  const handleDeleteUser = async (id) => {
    const existing = users.find((item) => item.id === id);
    const fullName = existing ? `${existing.fname || ''} ${existing.lname || ''}`.trim() : 'this user';
    const confirmed = await confirmUser({
      type: 'danger',
      title: 'Delete user?',
      message: `Remove ${fullName}'s account? They will no longer be able to sign in.`,
      confirmLabel: 'Delete user',
    });
    if (!confirmed) return;

    await runMutation(() => userService.delete(id));
    setUsers((prev) => prev.filter((item) => item.id !== id));
    showActionToast('deleted');
    refreshAfterMutation(['users', 'logs']);
  };

  const handleAddOffice = async (office) => {
    const confirmed = await confirmUser({
      type: 'warning',
      title: 'Create new office?',
      message: `Add "${office.name}" to the office list? It will appear in routing, reports, and user assignments.`,
      confirmLabel: 'Create office',
    });
    if (!confirmed) return null;

    const savedOffice = await runMutation(() => officeService.create(office));
    upsertOffice(savedOffice);
    showActionToast('created');
    refreshAfterMutation(['offices', 'logs']);
    return savedOffice;
  };

  const handleUpdateOffice = async (id, updates) => {
    const existing = offices.find((item) => item.id === id);
    const confirmed = await confirmUser({
      type: 'warning',
      title: 'Save office changes?',
      message: `Update "${existing?.name || 'this office'}" in the office list?`,
      confirmLabel: 'Save changes',
    });
    if (!confirmed) return null;

    const savedOffice = await runMutation(() => officeService.update(id, updates));
    upsertOffice(savedOffice);
    showActionToast('updated');
    refreshAfterMutation(['offices', 'logs']);
    return savedOffice;
  };

  const handleDeleteOffice = async (id) => {
    const existing = offices.find((item) => item.id === id);
    const confirmed = await confirmUser({
      type: 'danger',
      title: 'Delete office?',
      message: `Remove "${existing?.name || 'this office'}" from the office list? Documents already tied to it may keep their historical reference.`,
      confirmLabel: 'Delete office',
    });
    if (!confirmed) return;

    await runMutation(() => officeService.delete(id));
    setOffices((prev) => prev.filter((item) => item.id !== id));
    showActionToast('deleted');
    refreshAfterMutation(['offices', 'logs']);
  };

  // Phase 4 — Document Type CRUD handlers
  const handleAddDocumentType = async (data) => {
    const saved = await runMutation(() => documentTypeService.create(data), { inlineError: true });
    setDocumentTypes((prev) => [saved, ...prev]);
    showActionToast('created');
    refreshAfterMutation(['documentTypes', 'logs']);
    return saved;
  };

  const handleUpdateDocumentType = async (id, data) => {
    const saved = await runMutation(() => documentTypeService.update(id, data), { inlineError: true });
    setDocumentTypes((prev) => prev.map((t) => (t.id === id ? saved : t)));
    showActionToast('updated');
    refreshAfterMutation(['documentTypes', 'logs']);
    return saved;
  };

  const handleDeleteDocumentType = async (id) => {
    const existing = documentTypes.find((t) => t.id === id);
    const confirmed = await confirmUser({
      type: 'danger',
      title: 'Delete document type?',
      message: `Remove "${existing?.category || 'this type'}"? This cannot be undone.`,
      confirmLabel: 'Delete',
    });
    if (!confirmed) return;
    await runMutation(() => documentTypeService.delete(id));
    setDocumentTypes((prev) => prev.filter((t) => t.id !== id));
    showActionToast('deleted');
    refreshAfterMutation(['documentTypes', 'logs']);
  };

  const visibleTransmissions = useMemo(
    () => sortNewest(
      transmissions.filter((transmission) => isTransmissionVisibleToUser(transmission, currentUser, { role: currentRole })),
      ['createdAt', 'updatedAt', 'receivedAt', 'transmissionDate'],
    ),
    [transmissions, currentUser, currentRole],
  );
  const sentDocumentIds = useMemo(
    () => (currentRole === 'office'
      ? new Set(visibleTransmissions
        .filter((item) => item.fromOfficeId === currentUser?.officeId)
        .map((item) => item.documentId))
      : undefined),
    [currentRole, visibleTransmissions, currentUser?.officeId],
  );
  const visibleDocuments = useMemo(
    () => sortNewest(
      documents.filter((doc) => isDocumentVisibleToUser(doc, currentUser, { role: currentRole, sentDocumentIds })),
      ['createdAt', 'updatedAt', 'dateReceived'],
    ),
    [documents, currentUser, currentRole, sentDocumentIds],
  );
  const visibleDocumentIdSet = useMemo(
    () => new Set(visibleDocuments.map((doc) => doc.id)),
    [visibleDocuments],
  );
  const visibleArchives = useMemo(
    () => archives.filter((archive) => visibleDocumentIdSet.has(archive.documentId)),
    [archives, visibleDocumentIdSet],
  );
  const visibleLogs = useMemo(
    () => (currentRole === 'admin' || currentRole === 'mayor'
      ? logs
      : logs.filter((log) => log.userId === currentUser?.id || visibleDocumentIdSet.has(log.referenceId))),
    [currentRole, logs, currentUser?.id, visibleDocumentIdSet],
  );

  const primaryPageCollection = {
    documents: [visibleDocuments, 'documents', 'Documents'],
    archives: [visibleArchives, 'archives', 'Archives'],
    offices: [offices, 'offices', 'Offices'],
    users: [users, 'users', 'User Management'],
    'document-types': [documentTypes, 'documentTypes', 'Document Types'],
  }[currentPage];
  const showCollectionPage = !primaryPageCollection || primaryPageCollection[0].length > 0
    || [primaryPageCollection[1], ...(currentPage === 'archives' ? ['documents'] : [])]
      .every(key => sectionStates[key]?.status === 'ready' || sectionStates[key]?.hasLoaded === true);

  const getOfficeName = (officeId) => offices.find((office) => office.id === officeId)?.name || 'Unknown Office';
  const getDocument = (documentId) => visibleDocuments.find((doc) => doc.id === documentId);

  const overdueTransmissions = visibleTransmissions.filter((item) => {
    if (item.receivedBy || !item.transmissionDate) return false;
    const sentAt = new Date(item.transmissionDate);
    if (Number.isNaN(sentAt.getTime())) return false;
    const ageMs = Date.now() - sentAt.getTime();
    return ageMs > 1000 * 60 * 60 * 24 * 2;
  });

  const serverNotificationItems = serverNotifications
    .filter((item) => !item.isRead && !dismissedNotifications.includes(item.id))
    .slice(0, 10)
    .map((item) => ({
      id: item.id,
      type: item.type === 'danger' ? 'urgent' : item.type,
      text: item.title ? `${item.title}: ${item.message}` : item.message,
      page: item.page || 'documents',
      referenceType: item.referenceType,
      referenceId: item.referenceId,
      persisted: true,
    }));

  const rawNotifications = [
    ...visibleDocuments
      .filter((doc) => doc.priorityLevel === 'urgent' && doc.status !== 'Archived')
      .slice(0, 3)
      .map((doc) => ({ id: `urgent-${doc.id}`, type: 'urgent', status: doc.status, text: `Urgent: ${doc.subject} is ${doc.status}`, page: 'documents', referenceType: 'document', referenceId: doc.id })),
    ...visibleTransmissions
      .filter((item) => {
        if (item.receivedBy) return false;
        if (currentRole === 'admin' || currentRole === 'mayor') return true;
        return item.toOfficeId === currentUser?.officeId;
      })
      .slice(0, 3)
      .map((item) => {
        const doc = getDocument(item.documentId);
        return {
          id: `pending-${item.id}`,
          type: 'pending',
          status: 'In Transit',
          text: `Pending receipt: ${doc?.trackingNumber || item.id} is waiting for ${getOfficeName(item.toOfficeId)} to acknowledge the route.`,
          page: 'transmissions',
          referenceType: 'transmission',
          referenceId: item.id,
        };
      }),
    ...overdueTransmissions
      .slice(0, 2)
      .map((item) => {
        const doc = getDocument(item.documentId);
        return {
          id: `overdue-${item.id}`,
          type: 'overdue',
          status: 'In Transit',
          text: `Overdue receipt: ${doc?.trackingNumber || item.id} has not been acknowledged by ${getOfficeName(item.toOfficeId)} for more than 2 days.`,
          page: 'transmissions',
          referenceType: 'transmission',
          referenceId: item.id,
        };
      }),
  ];
  const rawNotificationItems = rawNotifications.filter((item) => !dismissedNotifications.includes(item.id));
  const notifications = [
    ...serverNotificationItems,
    ...rawNotificationItems,
  ].slice(0, 12);
  const notificationBadgeCount = serverNotificationItems.length + rawNotificationItems.length;

  const handleDismissNotification = async (id) => {
    const userId = currentUser.id;
    const persisted = serverNotifications.some((item) => item.id === id);
    setDismissalState(prev => ({
      userId, ids: [...new Set([...(prev.userId === userId ? prev.ids : readDismissals(localStorage, userId)), id])],
    }));

    if (!persisted) return;

    try {
      await notificationService.markRead(id);
      if (activeUserRef.current !== userId) return;
      setServerNotifications((prev) => prev.map((item) => (
        item.id === id ? { ...item, isRead: true } : item
      )));
    } catch {
      // The local dismissal keeps the alert out of the user's way until the next refresh.
    }
  };

  const handleNotificationSelect = async (item) => {
    const userId = currentUser.id;
    const request = ++notificationRequest.current;
    const isCurrent = () => activeUserRef.current === userId && request === notificationRequest.current;
    try {
      const target = await resolveNotificationTarget(item, currentUser, sentDocumentIds,
        transmissionService.getById, documentService.getById);
      if (!isCurrent()) return false;
      if (target) {
        if (target.delivery) upsertTransmission(target.delivery);
        upsertDocument(target.document);
        handleOpenDocument(target.document.id, target.delivery);
      } else {
        handleNavigate(item.page || 'documents');
      }
      void handleDismissNotification(item.id);
      return true;
    } catch (error) {
      if (isCurrent()) notifyUser({ type: 'warning', title: 'Unable to open alert', message: error.message });
      return false;
    }
  };

  const pendingTransmissions = visibleTransmissions.filter((item) => {
    if (item.receivedBy) return false;
    // Admin/Mayor: all pending moves. Office/Receptionist: only inbound to their office.
    if (currentRole === 'admin' || currentRole === 'mayor') return true;
    return item.toOfficeId === currentUser?.officeId;
  }).length;

  if (!currentUser) {
    return (
      <>
        <LoginPage onLogin={handleLogin} systemMessage={dataError} onNotify={notifyUser} />
        <AppModal
          open={appDialog.open}
          type={appDialog.type}
          title={appDialog.title}
          message={appDialog.message}
          confirmLabel={appDialog.confirmLabel}
          cancelLabel={appDialog.cancelLabel}
          onConfirm={appDialog.onConfirm}
          onCancel={appDialog.onCancel}
        />
      </>
    );
  }

  const renderPage = () => {
    if (currentPage === 'scan-documents') {
      return (
        <Scanner
          onCapture={handleScanCapture}
          currentUser={currentUser}
          offices={offices}
          documentTypes={documentTypes}
          device={device}
          onEditDocument={handleEditDocument}
          onOpenRecord={handleOpenDocument}
        />
      );
    }

    if (currentPage === 'logs') {
      return <ActivityLogs logs={visibleLogs} users={users} scoped={currentRole === 'office' || currentRole === 'receptionist'} />;
    }

    if (currentPage === 'device-panel' && currentRole === 'admin') {
      return (
        <DeviceControlPanel
          device={device}
          deviceState={sectionStates.device?.status}
          onRefresh={() => loadData({ keys: ['device', 'deviceEvents'], force: true })}
          logs={visibleLogs}
          users={users}
          offices={offices}
          deviceEvents={deviceEvents}
        />
      );
    }

    if (currentPage === 'reports') {
      return (
        <ReportsPage dataStates={sectionStates}
          documents={visibleDocuments}
          transmissions={visibleTransmissions}
          archives={visibleArchives}
          offices={offices}
          users={users}
          logs={visibleLogs}
          documentTypes={documentTypes}
          currentRole={currentRole}
          currentUser={currentUser}
          onNotify={notifyUser}
        />
      );
    }

    if (currentPage === 'profile-settings') {
      return (
        <ProfileSettings
          currentUser={currentUser}
          offices={offices}
          onUpdateProfile={handleUpdateProfile}
        />
      );
    }

    switch (currentRole) {
      case 'admin':
        switch (currentPage) {
          case 'dashboard':
            return (
              <AdminDashboard
                dataStates={sectionStates}
                documents={visibleDocuments}
                transmissions={visibleTransmissions}
                archives={visibleArchives}
                offices={offices}
                users={users}
                documentTypes={documentTypes}
                onNavigate={handleNavigate}
                onOpenDocument={handleOpenDocument}
                onStatusSelect={handleOpenDocumentsByStatus}
                currentUser={currentUser}
              />
            );
          case 'documents':
          case 'add-document':
            return (
              <DocumentList
                key={`documents-${documentFocusKey}`}
                documents={visibleDocuments}
                transmissions={visibleTransmissions}
                offices={offices}
                users={users}
                documentTypes={documentTypes}
                smsRefreshVersion={smsRefreshVersion}
                currentUser={currentUser}
                currentRole={currentRole}
                onAdd={handleAddDocument}
                onEdit={handleEditDocument}
                onDelete={handleDeleteDocument}
                onSendDocument={handleSendDocument}
                onSendReconciled={handleSendReconciled}
                pendingSendAttempts={pendingSendAttempts.current}
                onReturnToSender={handleReturnToSender}
                onReceiveTransmission={handleUpdateTransmission}
                onCancelTransmission={handleDeleteTransmission}
                onReceiveLocal={handleReceiveLocal}
                onVerifyDocument={handleVerifyDocument}
                onProcessDocument={handleProcessDocument}
                onWorkflowAction={handleWorkflowAction}
                workflowDrafts={workflowDrafts.current}
                onArchiveDocument={handleArchiveDocument}
                onResendSenderNotification={handleResendSenderNotification}
                focusDocumentId={documentFocusId}
                focusedDelivery={focusedDelivery}
                onFocusDocumentConsumed={handleFocusDocumentConsumed}
                initialStatusFilter={documentStatusFocus}
                autoOpenCreate={currentPage === 'add-document'}
                onNotify={notifyUser}
              />
            );
          case 'archives':
            return (
              <ArchiveList
                key={currentUser.id + currentRole}
                initialDocumentId={archiveFocus}
                archives={visibleArchives}
                documents={visibleDocuments}
                offices={offices}
                users={users}
                documentTypes={documentTypes}
                currentUser={currentUser}
                currentRole={currentRole}
                onAdd={handleAddArchive}
                onNotify={notifyUser}
              />
            );
          case 'offices':
            return (
              <OfficeList
                staffReady={sectionStates.users?.status === 'ready'}
                transfersReady={sectionStates.transmissions?.status === 'ready'}
                offices={offices}
                users={users}
                documents={visibleDocuments}
                transmissions={visibleTransmissions}
                onAddOffice={handleAddOffice}
                onUpdateOffice={handleUpdateOffice}
                onDeleteOffice={handleDeleteOffice}
              />
            );
          case 'users':
            return (
              <UserList
                users={users}
                offices={offices}
                onAddUser={handleAddUser}
                onUpdateUser={handleUpdateUser}
                onDeleteUser={handleDeleteUser}
              />
            );
          case 'document-types':
            return (
              <DocumentTypeList
                documentsReady={sectionStates.documents?.status === 'ready'}
                documentTypes={documentTypes}
                documents={visibleDocuments}
                onAddDocumentType={handleAddDocumentType}
                onUpdateDocumentType={handleUpdateDocumentType}
                onDeleteDocumentType={handleDeleteDocumentType}
              />
            );
          default:
            return (
              <AdminDashboard
                dataStates={sectionStates}
                documents={visibleDocuments}
                transmissions={visibleTransmissions}
                archives={visibleArchives}
                offices={offices}
                users={users}
                documentTypes={documentTypes}
                onNavigate={handleNavigate}
                onOpenDocument={handleOpenDocument}
                onStatusSelect={handleOpenDocumentsByStatus}
                currentUser={currentUser}
              />
            );
        }

      case 'mayor':
        switch (currentPage) {
          case 'dashboard':
            return (
              <AdminDashboard
                dataStates={sectionStates}
                documents={visibleDocuments}
                transmissions={visibleTransmissions}
                archives={visibleArchives}
                offices={offices}
                users={users}
                documentTypes={documentTypes}
                onNavigate={handleNavigate}
                onOpenDocument={handleOpenDocument}
                onStatusSelect={handleOpenDocumentsByStatus}
                currentUser={currentUser}
              />
            );
          case 'documents':
            return (
              <DocumentList
                key={`documents-${documentFocusKey}`}
                documents={visibleDocuments}
                transmissions={visibleTransmissions}
                offices={offices}
                users={users}
                documentTypes={documentTypes}
                smsRefreshVersion={smsRefreshVersion}
                currentUser={currentUser}
                currentRole={currentRole}
                onAdd={handleAddDocument}
                onEdit={handleEditDocument}
                onDelete={handleDeleteDocument}
                onSendDocument={handleSendDocument}
                onSendReconciled={handleSendReconciled}
                pendingSendAttempts={pendingSendAttempts.current}
                onReturnToSender={handleReturnToSender}
                onReceiveTransmission={handleUpdateTransmission}
                onCancelTransmission={handleDeleteTransmission}
                onReceiveLocal={handleReceiveLocal}
                onVerifyDocument={handleVerifyDocument}
                onProcessDocument={handleProcessDocument}
                onWorkflowAction={handleWorkflowAction}
                workflowDrafts={workflowDrafts.current}
                onArchiveDocument={handleArchiveDocument}
                onResendSenderNotification={handleResendSenderNotification}
                focusDocumentId={documentFocusId}
                focusedDelivery={focusedDelivery}
                onFocusDocumentConsumed={handleFocusDocumentConsumed}
                initialStatusFilter={documentStatusFocus}
                onNotify={notifyUser}
              />
            );
          case 'archives':
            return (
              <ArchiveList
                key={currentUser.id + currentRole}
                initialDocumentId={archiveFocus}
                archives={visibleArchives}
                documents={visibleDocuments}
                offices={offices}
                users={users}
                documentTypes={documentTypes}
                currentUser={currentUser}
                currentRole={currentRole}
                onAdd={handleAddArchive}
                onNotify={notifyUser}
              />
            );
          default:
            return (
              <AdminDashboard
                dataStates={sectionStates}
                documents={visibleDocuments}
                transmissions={visibleTransmissions}
                archives={visibleArchives}
                offices={offices}
                users={users}
                documentTypes={documentTypes}
                onNavigate={handleNavigate}
                onOpenDocument={handleOpenDocument}
                onStatusSelect={handleOpenDocumentsByStatus}
                currentUser={currentUser}
              />
            );
        }

      case 'office':
        switch (currentPage) {
          case 'dashboard':
            return (
              <AdminDashboard
                dataStates={sectionStates}
                documents={visibleDocuments}
                transmissions={visibleTransmissions}
                archives={visibleArchives}
                offices={offices}
                users={users}
                documentTypes={documentTypes}
                onNavigate={handleNavigate}
                onOpenDocument={handleOpenDocument}
                onStatusSelect={handleOpenDocumentsByStatus}
                currentUser={currentUser}
              />
            );
          case 'documents':
          case 'add-document':
            return (
              <DocumentList
                key={`documents-${documentFocusKey}`}
                documents={visibleDocuments}
                transmissions={visibleTransmissions}
                offices={offices}
                users={users}
                documentTypes={documentTypes}
                smsRefreshVersion={smsRefreshVersion}
                currentUser={currentUser}
                currentRole={currentRole}
                onAdd={handleAddDocument}
                onEdit={handleEditDocument}
                onDelete={handleDeleteDocument}
                onSendDocument={handleSendDocument}
                onSendReconciled={handleSendReconciled}
                pendingSendAttempts={pendingSendAttempts.current}
                onReturnToSender={handleReturnToSender}
                onReceiveTransmission={handleUpdateTransmission}
                onCancelTransmission={handleDeleteTransmission}
                onReceiveLocal={handleReceiveLocal}
                onVerifyDocument={handleVerifyDocument}
                onProcessDocument={handleProcessDocument}
                onWorkflowAction={handleWorkflowAction}
                workflowDrafts={workflowDrafts.current}
                onArchiveDocument={handleArchiveDocument}
                onResendSenderNotification={handleResendSenderNotification}
                focusDocumentId={documentFocusId}
                focusedDelivery={focusedDelivery}
                onFocusDocumentConsumed={handleFocusDocumentConsumed}
                initialStatusFilter={documentStatusFocus}
                autoOpenCreate={currentPage === 'add-document'}
                onNotify={notifyUser}
              />
            );
          default:
            return (
              <AdminDashboard
                dataStates={sectionStates}
                documents={visibleDocuments}
                transmissions={visibleTransmissions}
                archives={visibleArchives}
                offices={offices}
                users={users}
                documentTypes={documentTypes}
                onNavigate={handleNavigate}
                onOpenDocument={handleOpenDocument}
                onStatusSelect={handleOpenDocumentsByStatus}
                currentUser={currentUser}
              />
            );
        }

      case 'receptionist':
        switch (currentPage) {
          case 'dashboard':
          case 'receive-document':
            return (
              <ReceptionistDashboard
                dataStates={sectionStates}
                documents={visibleDocuments}
                transmissions={visibleTransmissions}
                offices={offices}
                users={users}
                documentTypes={documentTypes}
                currentUser={currentUser}
                onAddDocument={handleAddDocument}
                onReturnToSender={handleReturnToSender}
                onNavigate={handleNavigate}
                onOpenDocument={handleOpenDocument}
                onNotify={notifyUser}
              />
            );
          case 'documents':
            return (
              <DocumentList
                key={`documents-${documentFocusKey}`}
                documents={visibleDocuments}
                transmissions={visibleTransmissions}
                offices={offices}
                users={users}
                documentTypes={documentTypes}
                smsRefreshVersion={smsRefreshVersion}
                currentUser={currentUser}
                currentRole={currentRole}
                onAdd={handleAddDocument}
                onEdit={handleEditDocument}
                onDelete={handleDeleteDocument}
                onSendDocument={handleSendDocument}
                onSendReconciled={handleSendReconciled}
                pendingSendAttempts={pendingSendAttempts.current}
                onReceiveTransmission={handleUpdateTransmission}
                onCancelTransmission={handleDeleteTransmission}
                onReceiveLocal={handleReceiveLocal}
                onReturnToSender={handleReturnToSender}
                onVerifyDocument={handleVerifyDocument}
                onProcessDocument={handleProcessDocument}
                onWorkflowAction={handleWorkflowAction}
                workflowDrafts={workflowDrafts.current}
                onArchiveDocument={handleArchiveDocument}
                onResendSenderNotification={handleResendSenderNotification}
                focusDocumentId={documentFocusId}
                focusedDelivery={focusedDelivery}
                onFocusDocumentConsumed={handleFocusDocumentConsumed}
                initialStatusFilter={documentStatusFocus}
                onNotify={notifyUser}
              />
            );
          default:
            return (
              <ReceptionistDashboard
                dataStates={sectionStates}
                documents={visibleDocuments}
                offices={offices}
                users={users}
                documentTypes={documentTypes}
                currentUser={currentUser}
                onAddDocument={handleAddDocument}
                onReturnToSender={handleReturnToSender}
                onNavigate={handleNavigate}
                onOpenDocument={handleOpenDocument}
                onNotify={notifyUser}
              />
            );
        }

      default:
        return null;
    }
  };

  return (
    <RealtimeProvider enabled={Boolean(currentUser)}>
      <Layout
        currentPage={currentPage}
        currentRole={currentRole}
        currentUser={currentUser}
        officeName={offices.find((office) => office.id === currentUser?.officeId)?.name}
        officeDirectoryStatus={sectionStates.offices?.status}
        onNavigate={handleNavigate}
        onLogout={handleLogout}
        onOpenProfile={handleOpenProfile}
        pendingTransmissions={pendingTransmissions}
        dataError={dataError}
        saveError={saveError}
        isLoadingContent={false}
        isRefreshingContent={false}
        notifications={notifications}
        onDismissNotification={handleDismissNotification}
        onNotificationSelect={handleNotificationSelect}
      >
        <ErrorBoundary resetKey={`${currentPage}-${currentUser?.id || ''}`}>
          <DataSectionStatus keysToShow={pageSections} states={sectionStates} onRetry={async (key) => {
            try { await bootstrapApiBase({ force: true }); } catch { /* Section retry reports connection failure. */ }
            loadData({ keys: [key], force: true });
          }} />
          <Suspense fallback={<div role="status" className="page-content-loading"><LoadingSkeleton compact /> Loading page…</div>}>
            {showCollectionPage ? renderPage() : (
              <PageShell header={<div className="page-header"><div className="page-header-left"><h1>{primaryPageCollection[2]}</h1></div></div>}>
                {sectionStates[primaryPageCollection[1]]?.status === 'error' || (currentPage === 'archives' && sectionStates.documents?.status === 'error')
                  ? <p role="status">Results unavailable. Retry the failed section above.</p>
                  : <LoadingSkeleton />}
              </PageShell>
            )}
          </Suspense>
        </ErrorBoundary>
      </Layout>
      <AppModal
        open={appDialog.open}
        type={appDialog.type}
        title={appDialog.title}
        message={appDialog.message}
        confirmLabel={appDialog.confirmLabel}
        cancelLabel={appDialog.cancelLabel}
        onConfirm={appDialog.onConfirm}
        onCancel={appDialog.onCancel}
      />
      <ActionToast toast={actionToast} onDone={clearActionToast} />
    </RealtimeProvider>
  );
}

export default App;
