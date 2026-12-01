import React from 'react';
import ReceptionDestination from './ReceptionDestination';
import { getRegistrationMayorRequirement } from '../utils/registrationRouting';
import { priorityLevels } from '../data/mockData';

function Field({ id, name, label, required, hint, error, as: Control = 'input', ...props }) {
  const description = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="form-group">
      <label htmlFor={id} className="form-label">{label}{required && <> <span className="required-mark">*</span></>}</label>
      <Control {...props} id={id} name={name} required={required}
        className={`${Control === 'select' ? 'form-select' : 'form-input'}${error ? ' is-invalid' : ''}`}
        aria-invalid={error ? 'true' : 'false'} aria-describedby={description || undefined} />
      {error && <p id={`${id}-error`} className="form-field-error">{error}</p>}
      {hint && <p id={`${id}-hint`} className="field-hint">{hint}</p>}
    </div>
  );
}

export default function RegistrationFields({
  id, values, errors, onChange, onContactBlur, offices, origin, mayor, documentTypes, isOtherType,
  edit = false, internal = false, chooseDirection = false, showNotifySender = false,
  subjectHint, typeHint, children,
}) {
  const type = documentTypes.find(item => item.id === values.documentTypeId);
  const requestMayorAction = internal && !edit;
  const requirement = getRegistrationMayorRequirement(internal ? null : type,
    requestMayorAction ? values.requestedMayorAction : null);
  const needsClassification = type?.requiresMayorReception && !type.mayorRequirement
    && requirement === 'direct' && values.destinationOfficeId && values.destinationOfficeId !== mayor;
  const documentTypeHint = needsClassification
    ? 'Ask an Admin to select a Mayor requirement for this document type.'
    : typeHint;
  const field = (name, suffix = name) => ({
    id: `${id}-${suffix}`,
    name,
    value: values[name] ?? '',
    error: errors[name],
    onChange: event => onChange(name, event.target.value),
  });

  return (
    <div className="registration-fields">
      <Field {...field('subject')} label="Document subject" required
        placeholder="Enter document subject" hint={subjectHint || 'Use a short subject staff can recognize in lists and reports.'} />
      <div className="registration-field-grid">
        {!internal && (
          <div className="registration-type-fields">
            <Field {...field('documentTypeId', 'type')} as="select" label="Document type" required value={type?.id || ''} hint={documentTypeHint}>
              <option value="" disabled>Choose a document type</option>
              {documentTypes.map(item => <option key={item.id} value={item.id}>{item.category}</option>)}
            </Field>
            {isOtherType && <Field {...field('documentTypeOther', 'other-type')} label="Specify document type" required />}
          </div>
        )}
        <Field {...field('priorityLevel', 'priority')} as="select" label="Priority level">
          {priorityLevels.map(level => <option key={level.id} value={level.id}>{level.label}</option>)}
        </Field>
        {chooseDirection && (
          <Field {...field('documentDirection', 'direction')} as="select" label="Direction" disabled={edit}>
            <option>Incoming</option>
            <option>Outgoing</option>
          </Field>
        )}
        <Field {...field('dateReceived', 'date')} label="Date received" type="date" disabled hint="Set by the registration date." />
      </div>
      <div className="registration-field-grid">
        <ReceptionDestination id={`${id}-destination`} offices={offices} origin={origin} mayor={mayor}
          destination={values.destinationOfficeId} requirement={requirement} disabled={edit} error={errors.destinationOfficeId}
          onChange={value => onChange('destinationOfficeId', value)} />
        {requestMayorAction && (
          <Field {...field('requestedMayorAction', 'mayor-action')} as="select" label="Mayor requirement" required>
            <option value="" disabled>Choose a requirement</option>
            <option value="information">No approval or signature required</option>
            <option value="approval">Approval required</option>
            <option value="signature">Signature required</option>
          </Field>
        )}
      </div>
      <fieldset className="registration-sender">
        <legend>Sender details</legend>
        <Field {...field('senderName', 'sender-name')} label="Sender name" required
          placeholder="Full name of the sender" hint="Identifies the sender in the staff record." />
        <div className="registration-field-grid">
          <Field {...field('senderContact', 'contact')} label="Contact number (optional)" type="tel"
            autoComplete="tel" inputMode="tel" placeholder="09XX-XXX-XXXX"
            hint="Philippine mobile (09XXXXXXXXX or +639XXXXXXXXX) for SMS updates."
            onBlur={onContactBlur} />
          {!internal && <Field {...field('originOfficeOther', 'organization')} label="Source organization (optional)"
            disabled={edit} hint={edit ? 'Fixed after registration.' : undefined} />}
        </div>
        {showNotifySender && (
          <label className="checkbox-row">
            <input type="checkbox" name="notifySender" checked={values.notifySender}
              onChange={event => onChange('notifySender', event.target.checked)} />
            Send SMS tracking updates when a contact number is provided
          </label>
        )}
        <Field {...field('remarks')} as="textarea" label="Remarks (optional)" rows={2} />
      </fieldset>
      {children}
    </div>
  );
}
