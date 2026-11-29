import React, { useEffect, useState } from 'react';
import { Copy } from 'lucide-react';

export default function TrackingNumberCopy({ number }) {
  const [notice, setNotice] = useState(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  if (!number) return null;

  async function copy(event) {
    const label = event.currentTarget.querySelector('span');
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(number);
      } else {
        // Plain HTTP on the office LAN may only support the selection-based copy command.
        const range = document.createRange();
        range.selectNodeContents(label);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        if (!document.execCommand('copy')) throw new Error('Copy unavailable');
        selection.removeAllRanges();
      }
      setNotice({ message: 'Tracking number copied.' });
    } catch {
      setNotice({ message: 'Copy unavailable. Select the number and copy it manually.' });
    }
  }

  return <>
    <button type="button" className="tracking-number-copy" title="Copy tracking number"
      aria-label={`Copy tracking number ${number}`} onClick={copy}>
      <span>{number}</span><Copy size={12} aria-hidden="true" />
    </button>
    <span role="status" className="tracking-copy-notice">{notice?.message}</span>
  </>;
}
