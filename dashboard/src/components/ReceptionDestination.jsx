import React from 'react';

export default function ReceptionDestination({ id, offices, origin, destination, mayor, type, error, disabled, onChange }) {
  const available = disabled ? offices : offices.filter(office => office.id !== origin);
  const selected = available.find(office => office.id === destination);
  const mayorOffice = offices.find(office => office.id === mayor);
  let hint = '';
  if (disabled) {
    hint = 'Office routing is recorded in the document history.';
  } else if (selected && origin === mayor && type?.requiresMayorApproval) {
    hint = 'The Mayor must sign before this document is sent.';
  } else if (selected && mayorOffice && origin !== mayor) {
    if (type?.requiresMayorApproval) {
      hint = destination === mayor
        ? 'The Mayor must sign after receiving this document.'
        : `Goes to ${mayorOffice.name} for signature before delivery to the destination office.`;
    } else if (type?.requiresMayorReception && destination !== mayor) {
      hint = `Goes to ${mayorOffice.name} for receipt before delivery to the destination office.`;
    }
  }
  const description = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="form-group document-registration-destination">
      <label htmlFor={id} className="form-label">Destination office <span className="required-mark">*</span></label>
      <select id={id} className={`form-select${error ? ' is-invalid' : ''}`} required disabled={disabled}
        aria-invalid={Boolean(error)} aria-describedby={description || undefined}
        value={selected?.id || ''} onChange={event => onChange(event.target.value)}>
        <option value="" disabled>Choose an office</option>
        {available.map(office => <option key={office.id} value={office.id}>{office.name}</option>)}
      </select>
      {error && <p id={`${id}-error`} className="form-field-error">{error}</p>}
      {hint && <p id={`${id}-hint`} className="field-hint">{hint}</p>}
    </div>
  );
}
