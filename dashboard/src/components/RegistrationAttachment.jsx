import React, { useRef } from 'react';
import { Paperclip, Trash2, X } from 'lucide-react';

export default function RegistrationAttachment({ id, files = [], selected, error, onSelect, onRemove }) {
  const input = useRef(null);
  return (
    <div className="form-group">
      <label htmlFor={id} className="form-label">Scanned file attachment <span className="required-mark">*</span></label>
      {Boolean(files.length) && (
        <div className="attachment-list">
          {files.map(file => (
            <div key={file.id} className="attachment-item">
              <div className="attachment-link"><Paperclip size={14} /><span>{file.name}</span></div>
              <button type="button" className="attachment-remove" aria-label={`Remove ${file.name}`}
                onClick={() => onRemove(file.id)}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
      )}
      <input ref={input} id={id} name="attachmentFile" type="file" accept="image/*,.pdf" required={!files.length}
        className={`form-input${error ? ' is-invalid' : ''}`} aria-invalid={Boolean(error)}
        aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`}
        onChange={event => onSelect(event.target.files?.[0] || null)} />
      {error && <p id={`${id}-error`} className="form-field-error">{error}</p>}
      {selected && (
        <div className="attachment-item">
          <span>Selected: {selected.name}</span>
          <button type="button" className="attachment-remove" aria-label="Clear selected file" onClick={() => {
            input.current.value = '';
            onSelect(null);
          }}><X size={14} /></button>
        </div>
      )}
      <p id={`${id}-hint`} className="field-hint">Attach a scanned image or PDF.</p>
    </div>
  );
}
