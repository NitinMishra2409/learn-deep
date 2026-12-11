import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageOff, X, ZoomIn, ZoomOut } from 'lucide-react';
import { Button, Panel } from '../../../ui/index.jsx';

export const attemptPhotoUrl = (attempt, name) => `/api/problems/${encodeURIComponent(attempt.problemId)}/attempts/${encodeURIComponent(attempt.id)}/photos/${encodeURIComponent(name)}`;

// Only https://github.com/... links are ever rendered as links.
export const safeGitHubUrl = (url) => (typeof url === 'string' && /^https:\/\/github\.com\//.test(url) ? url : null);

export function RepoLink({ attempt }) {
  const url = safeGitHubUrl(attempt.repoUrl);
  if (!url) return null;
  return (
    <p className="text-sm">
      <span className="text-fg-muted">GitHub repo: </span>
      <a href={url} target="_blank" rel="noopener noreferrer" className="break-all underline">{url}</a>
    </p>
  );
}

// Shown by a tool that needs an open Attempt (repo link, photos, runs recorded on the Attempt).
export function NeedsAttempt({ children }) {
  return <Panel className="border-dashed text-sm text-fg-muted">{children}</Panel>;
}

// ---- Paper work photos: thumbnails + zoomable lightbox (math Problems) ----
// Used by the open Attempt (MathTool) and by past Attempts (HistoryPanel).

const ZOOM_STEPS = [1, 1.5, 2, 3, 4];

function PhotoThumb({ attempt, name, index, total, onOpen }) {
  const [broken, setBroken] = useState(false); // e.g. HEIC cannot be decoded by most desktop browsers
  return (
    <li>
      <button
        type="button"
        onClick={(e) => onOpen(index, e.currentTarget)}
        aria-label={`Open photo ${index + 1} of ${total}`}
        className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-md border border-line bg-raised hover:border-line-strong"
      >
        {broken ? (
          <span className="flex flex-col items-center gap-1 px-1 text-center text-[11px] text-fg-muted">
            <ImageOff aria-hidden size={18} />
            {name.split('.').pop().toUpperCase()}
          </span>
        ) : (
          <img src={attemptPhotoUrl(attempt, name)} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover" />
        )}
      </button>
    </li>
  );
}

export function PhotoGallery({ attempt, label = "Uploaded paper work photos" }) {
  const photos = attempt.photos ?? [];
  const [open, setOpen] = useState(null); // { index }
  const opener = useRef(null);
  if (!photos.length) return null;
  return (
    <>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label={label}>
        {photos.map((name, i) => (
          <PhotoThumb key={name} attempt={attempt} name={name} index={i} total={photos.length} onOpen={(index, el) => { opener.current = el; setOpen({ index }); }} />
        ))}
      </ul>
      {open && (
        <Lightbox
          attempt={attempt}
          photos={photos}
          start={Math.min(open.index, photos.length - 1)}
          onClose={() => { setOpen(null); opener.current?.focus(); }}
        />
      )}
    </>
  );
}

// Native modal <dialog>: focus trap, Escape and inert background come from the browser.
// Focus goes back to the thumbnail that opened it (onClose).
function Lightbox({ attempt, photos, start, onClose }) {
  const ref = useRef(null);
  const [index, setIndex] = useState(start);
  const [zoom, setZoom] = useState(1);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);
  const name = photos[index];
  const go = (to) => { setIndex(to); setZoom(1); setBroken(false); };
  const step = (dir) => setZoom((z) => ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, ZOOM_STEPS.indexOf(z) + dir))]);
  const onKeyDown = (e) => {
    if (e.key === '+' || e.key === '=') { e.preventDefault(); step(1); }
    else if (e.key === '-') { e.preventDefault(); step(-1); }
    else if (e.key === '0') { e.preventDefault(); setZoom(1); }
    else if (e.key === 'ArrowRight' && index < photos.length - 1 && e.target === e.currentTarget) go(index + 1);
    else if (e.key === 'ArrowLeft' && index > 0 && e.target === e.currentTarget) go(index - 1);
  };
  return (
    <dialog
      ref={ref}
      aria-label={`Paper work photo ${index + 1} of ${photos.length}`}
      onClose={onClose}
      onKeyDown={onKeyDown}
      onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
      className="m-auto h-[90vh] w-[min(94vw,72rem)] max-w-none overflow-hidden rounded-lg border border-line-strong bg-canvas p-0 text-fg backdrop:bg-black/70"
    >
      <div className="flex h-full flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <span className="tnum text-sm text-fg-muted">Photo {index + 1} of {photos.length}</span>
          <div className="ml-auto flex items-center gap-1">
            <Button size="sm" variant="ghost" aria-label="Previous photo" disabled={index === 0} onClick={() => go(index - 1)}><ChevronLeft aria-hidden size={16} /></Button>
            <Button size="sm" variant="ghost" aria-label="Next photo" disabled={index === photos.length - 1} onClick={() => go(index + 1)}><ChevronRight aria-hidden size={16} /></Button>
            <Button size="sm" variant="ghost" aria-label="Zoom out" disabled={zoom === ZOOM_STEPS[0]} onClick={() => step(-1)}><ZoomOut aria-hidden size={16} /></Button>
            <span className="tnum w-12 text-center text-sm" role="status" aria-label="Zoom level">{Math.round(zoom * 100)}%</span>
            <Button size="sm" variant="ghost" aria-label="Zoom in" disabled={zoom === ZOOM_STEPS.at(-1)} onClick={() => step(1)}><ZoomIn aria-hidden size={16} /></Button>
            <Button size="sm" variant="ghost" onClick={() => setZoom(1)} disabled={zoom === 1}>Reset zoom</Button>
            <Button size="sm" variant="outline" aria-label="Close photo" onClick={() => ref.current?.close()}><X aria-hidden size={16} /> Close</Button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto bg-raised p-2" tabIndex={0} aria-label="Photo, scrollable when zoomed" role="group">
          {broken ? (
            <p className="p-6 text-sm text-fg-muted">
              This browser cannot preview this image format. <a className="underline" href={attemptPhotoUrl(attempt, name)} target="_blank" rel="noopener noreferrer">Open the original file</a>.
            </p>
          ) : (
            <img
              src={attemptPhotoUrl(attempt, name)}
              alt={`Paper work photo ${index + 1}`}
              onError={() => setBroken(true)}
              style={{ width: `${zoom * 100}%`, maxWidth: 'none', height: 'auto' }}
              className="mx-auto block"
              draggable={false}
            />
          )}
        </div>
        <p className="border-t border-line px-3 py-1.5 text-xs text-fg-subtle">Keys: + and - zoom, 0 resets, Escape closes.</p>
      </div>
    </dialog>
  );
}
