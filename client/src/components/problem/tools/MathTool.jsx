import { useState } from 'react';
import { Button } from '../../../ui/index.jsx';
import { mergeAttempt, useProblemContext } from '../../../state/problemStore.js';
import { fieldClass } from '../bits.jsx';
import { NeedsAttempt, attemptPhotoUrl } from './shared.jsx';

// math Problems: photos of paper work (POST raw image to .../attempts/:id/photos).
// PLACEHOLDER-GRADE: file picker + thumbnails; ticket #40 adds drag/drop, paste and the lightbox.
export default function MathTool() {
  const { attempt } = useProblemContext();
  const [message, setMessage] = useState(null);
  if (!attempt) {
    return (
      <NeedsAttempt>
        <p>Start an Attempt (in the Attempt section) to attach photos of your paper work.</p>
      </NeedsAttempt>
    );
  }
  const upload = async (file) => {
    setMessage({ text: 'Uploading…' });
    const type = file.type || (/\.heic$/i.test(file.name) ? 'image/heic' : 'application/octet-stream');
    const res = await fetch(`/api/problems/${encodeURIComponent(attempt.problemId)}/attempts/${encodeURIComponent(attempt.id)}/photos`, {
      method: 'POST', headers: { 'Content-Type': type }, body: file,
    });
    const data = await res.json();
    if (!res.ok) return setMessage({ text: `Not uploaded: ${data.error}`, error: true });
    mergeAttempt(data);
    setMessage({ text: 'Uploaded' });
  };
  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="photo-input" className="mb-1 block text-sm font-medium">Photos of paper work</label>
        <input
          id="photo-input"
          type="file"
          accept="image/jpeg,image/png,image/heic,image/webp"
          className={fieldClass}
          onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) upload(f); }}
        />
        {message && <p role="status" className={message.error ? 'mt-1 text-sm text-fail' : 'mt-1 text-sm text-fg-muted'}>{message.text}</p>}
      </div>
      {attempt.photos?.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {attempt.photos.map((name) => (
            <a key={name} href={attemptPhotoUrl(attempt, name)} target="_blank" rel="noopener noreferrer">
              <img src={attemptPhotoUrl(attempt, name)} alt={`Photo ${name}`} className="max-h-40 max-w-full rounded border border-line" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
