import { useEffect, useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { Button } from '../../../ui/index.jsx';
import { flushSaves, mergeAttempt, useProblemContext } from '../../../state/problemStore.js';
import { cx } from '../bits.jsx';
import { NeedsAttempt, PhotoGallery } from './shared.jsx';

const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];

// Browsers often report HEIC (and HEIF) with an empty or generic type; fall back to the extension.
function photoType(file) {
  if (TYPES.includes(file.type)) return file.type;
  if (/^image\/hei[cf]$/.test(file.type) || /\.hei[cf]$/i.test(file.name)) return 'image/heic';
  return null;
}

// math Problems: Paper Work Photo Uploader & Lightbox Gallery. Photos arrive by file picker,
// drag-and-drop or clipboard paste; each is POSTed raw to .../attempts/:id/photos and the server's
// Attempt is merged back without touching what the learner is typing in the notebook.
export default function MathTool() {
  const { attempt } = useProblemContext();
  const [message, setMessage] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const picker = useRef(null);
  const attemptRef = useRef(attempt);
  attemptRef.current = attempt;

  const uploadAll = async (files) => {
    const target = attemptRef.current;
    if (!target || !files.length) return;
    setBusy(true);
    await flushSaves(); // unsaved typing goes out first; the photo upload never replaces it
    let done = 0;
    for (const file of files) {
      const type = photoType(file);
      if (!type) { setMessage({ text: `Not uploaded: ${file.name || 'that file'} is not a JPEG, PNG, WebP or HEIC image`, error: true }); continue; }
      if (file.size > MAX_BYTES) { setMessage({ text: `Not uploaded: ${file.name || 'that photo'} is larger than 10 MB`, error: true }); continue; }
      setMessage({ text: `Uploading ${file.name || 'photo'}…` });
      try {
        const res = await fetch(`/api/problems/${encodeURIComponent(target.problemId)}/attempts/${encodeURIComponent(target.id)}/photos`, {
          method: 'POST', headers: { 'Content-Type': type }, body: file,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) { setMessage({ text: `Not uploaded: ${data.error ?? res.statusText}`, error: true }); continue; }
        mergeAttempt(data);
        done += 1;
        setMessage({ text: done === 1 ? 'Photo uploaded' : `${done} photos uploaded` });
      } catch (err) {
        setMessage({ text: `Not uploaded: ${err.message}`, error: true });
      }
    }
    setBusy(false);
  };
  const uploadRef = useRef(uploadAll);
  uploadRef.current = uploadAll;

  // Paste an image from anywhere on the page (the notebook's text fields included). Plain-text
  // pastes are left alone, so typing is never disturbed.
  const canPaste = Boolean(attempt);
  useEffect(() => {
    if (!canPaste) return undefined;
    const onPaste = (e) => {
      const images = [...(e.clipboardData?.files ?? [])].filter((f) => photoType(f));
      if (!images.length) return;
      e.preventDefault();
      uploadRef.current(images);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [canPaste]);

  if (!attempt) {
    return (
      <NeedsAttempt>
        <p>Start an Attempt (in the Attempt section) to attach photos of your paper work.</p>
      </NeedsAttempt>
    );
  }
  return (
    <div className="space-y-3">
      <div
        role="group"
        aria-label="Paper work photo drop zone"
        onDragOver={(e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setDragging(true); } }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          uploadAll([...e.dataTransfer.files]);
        }}
        className={cx(
          'rounded-lg border border-dashed p-4 text-sm transition-colors',
          dragging ? 'border-accent bg-raised' : 'border-line-strong',
        )}
      >
        <div className="flex flex-wrap items-center gap-3">
          <ImagePlus aria-hidden size={20} className="text-fg-subtle" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{dragging ? 'Drop to upload' : 'Drag photos here, paste a screenshot, or choose files'}</p>
            <p className="text-xs text-fg-muted">JPEG, PNG, WebP or HEIC, up to 10 MB each.</p>
          </div>
          <Button size="sm" disabled={busy} onClick={() => picker.current?.click()}>Choose photos</Button>
          <input
            ref={picker}
            type="file"
            multiple
            aria-label="Photos of paper work"
            accept="image/jpeg,image/png,image/heic,image/heif,image/webp,.heic,.heif"
            className="sr-only"
            onChange={(e) => { const files = [...e.target.files]; e.target.value = ''; uploadAll(files); }}
          />
        </div>
        <p role="status" className={cx('mt-2 text-sm', message?.error ? 'text-fail' : 'text-fg-muted')}>{message?.text ?? ''}</p>
      </div>
      <PhotoGallery attempt={attempt} />
    </div>
  );
}
