import React, { useId, useRef, useState } from 'react';
import PageShell from '../components/PageShell';
import ModalOverlay from '../components/ModalOverlay';
import { focusFormError } from '../utils/formAccessibility';
import { createSubmissionGate } from '../utils/submissionGate';
import { Search, Plus, Edit2, Trash2, X } from 'lucide-react';

const MAYOR_REQUIREMENTS = {
  direct: 'Direct',
  approval: 'Approval required',
  signature: 'Signature required',
};

const getRequirement = type => type.mayorRequirement
  || (type.requiresMayorApproval ? 'signature' : type.requiresMayorReception ? '' : 'direct');

const DocumentTypeList = ({
  documentTypes = [],
  documents = [],
  documentsReady,
  onAddDocumentType,
  onUpdateDocumentType,
  onDeleteDocumentType,
}) => {
  const formId = useId();
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editType, setEditType] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const submitGate = useRef(null);
  if (!submitGate.current) submitGate.current = createSubmissionGate(setIsSaving);

  const [formData, setFormData] = useState({
    category: '',
    mayorRequirement: 'direct',
  });

  const closeForm = () => {
    if (!isSaving) setShowForm(false);
  };

  const filtered = documentTypes.filter((t) =>
    t.category?.toLowerCase().includes(search.toLowerCase()),
  );

  const openForm = (type = null) => {
    setFormError('');
    if (type) {
      setEditType(type);
      setFormData({
        category: type.category || '',
        mayorRequirement: getRequirement(type),
      });
    } else {
      setEditType(null);
      setFormData({ category: '', mayorRequirement: 'direct' });
    }
    setShowForm(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    return submitGate.current(async () => {
      setFormError('');
      try {
        const saved = editType
          ? await onUpdateDocumentType(editType.id, formData)
          : await onAddDocumentType(formData);
        if (!saved) return;
        setShowForm(false);
        setEditType(null);
      } catch (error) {
        setFormError(error?.message || 'Unable to save this document type.');
        focusFormError(form);
      }
    });
  };

  const getDocumentCount = (typeId) => documents.filter((d) => d.documentTypeId === typeId).length;

  return (
    <>
      <PageShell
        header={
          <div className="page-header">
            <div className="page-header-left">
              <h1>Document Types</h1>
              <p>Configure document categories and their routing behavior</p>
            </div>
            <div className="page-header-actions page-header-actions--inline page-header-actions--mobile-only">
              <button className="btn btn-primary" onClick={() => openForm()}>
                <Plus size={16} /> New Type
              </button>
            </div>
          </div>
        }
        toolbar={
          <div className="page-toolbar-row">
            <div className="filter-dropdown filter-dropdown-search">
              <label htmlFor={`${formId}-search`}>Search</label>
              <div className="search-bar document-search-bar">
                <Search size={16} color="var(--text-muted)" />
                <input id={`${formId}-search`}
                  type="text"
                  placeholder="Search document types..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="page-toolbar-actions page-toolbar-actions--desktop-only">
              <button className="btn btn-primary" onClick={() => openForm()}>
                <Plus size={16} /> New Type
              </button>
            </div>
          </div>
        }
      >
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Mayor requirement</th>
                <th style={{ textAlign: 'center' }}>Documents</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
                    No document types found.
                  </td>
                </tr>
              ) : (
                filtered.map((type) => {
                  const requirement = getRequirement(type);
                  const docCount = getDocumentCount(type.id);
                  return (
                    <tr key={type.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{type.category}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{type.id}</div>
                      </td>
                      <td>{MAYOR_REQUIREMENTS[requirement] || 'Receipt only (legacy)'}</td>
                      <td style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{documentsReady ? docCount : '—'}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                          <button className="btn btn-sm btn-secondary" aria-label={`Edit ${type.category}`} onClick={() => openForm(type)}>
                            <Edit2 size={14} />
                          </button>
                          <button
                            className="btn btn-sm btn-danger"
                            onClick={() => onDeleteDocumentType(type.id)}
                            disabled={!documentsReady || docCount > 0}
                            aria-label={'Delete ' + type.category}
                            title={!documentsReady ? 'Waiting for document usage' : docCount > 0 ? 'This type is used by documents' : 'Delete'}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </PageShell>

      {showForm && (
        <ModalOverlay aria-labelledby={`${formId}-form-title`} onClose={closeForm}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id={`${formId}-form-title`}>{editType ? 'Edit Document Type' : 'New Document Type'}</h2>
              <button type="button" className="btn-icon" aria-label="Close document type form" disabled={isSaving} onClick={closeForm}><X size={18} /></button>
            </div>
            <form onSubmit={handleSubmit} aria-busy={isSaving} aria-describedby={formError ? `${formId}-form-error` : undefined}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', padding: '1.5rem' }}>
                {formError && <div id={`${formId}-form-error`} className="form-error-summary" role="alert" data-form-error tabIndex={-1}>{formError}</div>}
                {/* Category */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor={`${formId}-category`} className="form-label">Category Name <span className="required">*</span></label>
                  <input id={`${formId}-category`}
                    className="form-input"
                    type="text"
                    required
                    value={formData.category}
                    onChange={(e) => setFormData((p) => ({ ...p, category: e.target.value }))}
                    placeholder="e.g. Memorandum, Executive Order"
                  />
                </div>

                <div className="form-group">
                  <label htmlFor={`${formId}-mayor-requirement`} className="form-label">Mayor requirement <span className="required-mark">*</span></label>
                  <select id={`${formId}-mayor-requirement`} name="mayorRequirement" className="form-select" required
                    aria-describedby={`${formId}-mayor-requirement-hint`} value={formData.mayorRequirement}
                    onChange={event => setFormData(previous => ({ ...previous, mayorRequirement: event.target.value }))}>
                    <option value="" disabled>Choose a requirement for this type</option>
                    {Object.entries(MAYOR_REQUIREMENTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                  <p id={`${formId}-mayor-requirement-hint`} className="field-hint">Applies to new registrations of this type.</p>
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" disabled={isSaving} onClick={closeForm}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={isSaving}>
                  {isSaving ? 'Saving...' : (editType ? 'Save Changes' : 'Create Type')}
                </button>
              </div>
            </form>
          </div>
        </ModalOverlay>
      )}
    </>
  );
};

export default DocumentTypeList;
