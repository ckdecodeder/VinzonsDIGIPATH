import React from 'react';
import { getRegistrationRouteHint } from '../utils/registrationRouting';

export default function ReceptionDestination({ id, offices, origin, destination, mayor, requirement, error, disabled, onChange }) {
  const selected = offices.find(office => office.id === destination);
  const mayorName = offices.find(office => office.id === mayor)?.name || 'the Mayor’s Office';
  const hint = disabled ? 'Office routing is recorded in the document history.'
    : getRegistrationRouteHint({ origin, destination: selected?.id, mayor, mayorName, requirement });
  const description = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="form-group document-registration-destination">
      <label htmlFor={id} className="form-label">Destination office <span className="required-mark">*</span></label>
      <select id={id} name="destinationOfficeId" className={`form-select${error ? ' is-invalid' : ''}`} required disabled={disabled}
        aria-invalid={Boolean(error)} aria-describedby={description || undefined}
        value={selected?.id || ''} onChange={event => onChange(event.target.value)}>
        <option value="" disabled>Choose an office</option>
        {offices.map(office => <option key={office.id} value={office.id}>{office.name}</option>)}
      </select>
      {error && <p id={`${id}-error`} className="form-field-error">{error}</p>}
      {hint && <p id={`${id}-hint`} className="field-hint">{hint}</p>}
    </div>
  );
}
