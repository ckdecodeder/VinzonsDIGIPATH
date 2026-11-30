import React from 'react';

export default function ReceptionDestination({ id, offices, origin, destination, mayor, type, error, disabled, onChange }) {
  const available = disabled ? offices : offices.filter(office => office.id !== origin);
  const selected = available.find(office => office.id === destination);
  const mayorFirst = origin !== mayor && (type?.requiresMayorApproval || type?.requiresMayorReception);
  const firstStop = mayorFirst ? offices.find(office => office.id === mayor) : selected;
  return (
    <div className="form-group document-registration-destination">
      <label htmlFor={id} className="form-label">{disabled ? 'Destination office' : 'Final receiving office'} <span className="required-mark">*</span></label>
      <select id={id} className={`form-select${error ? ' is-invalid' : ''}`} required disabled={disabled}
        aria-invalid={Boolean(error)} aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`}
        value={selected?.id || ''} onChange={event => onChange(event.target.value)}>
        <option value="" disabled>Choose an office</option>
        {available.map(office => <option key={office.id} value={office.id}>{office.name}</option>)}
      </select>
      {error && <p id={`${id}-error`} className="form-field-error">{error}</p>}
      <p id={`${id}-hint`} className="field-hint">{disabled ? 'Office routing is recorded in the document history.'
        : selected && firstStop ? `First stop: ${firstStop.name}.` : 'Choose the office that must receive this document.'}</p>
    </div>
  );
}
