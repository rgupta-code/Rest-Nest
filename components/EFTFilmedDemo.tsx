import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

// Chapter marks follow the actual recording. It has a different cadence
// from the counted session, so it never advances the user's tap progress.
const chapters = [
  { label: 'Eyebrow', start: 0 },
  { label: 'Side of eye', start: 3.24 },
  { label: 'Under eye', start: 6.28 },
  { label: 'Under nose', start: 8.82 },
  { label: 'Chin', start: 10.86 },
];

export default function EFTFilmedDemo({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(0);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="demo-title"
      className="m-auto w-[min(94vw,460px)] rounded-3xl bg-white p-4 text-serene-ink shadow-xl backdrop:bg-slate-950/65"
      onCancel={onClose}
    >
      <div className="flex items-center justify-between gap-2 pb-3">
        <div>
          <h3 id="demo-title" className="font-display text-xl">Filmed demonstration</h3>
          <p className="text-xs text-serene-muted">Five face points · Silent video</p>
        </div>
        <button onClick={onClose} aria-label="Close demonstration" className="rounded-full bg-serene-mist p-3">
          <X size={18} />
        </button>
      </div>
      <video
        ref={video}
        src="/videos/eft/filmed-demo.mp4"
        muted autoPlay controls playsInline
        aria-label="A woman demonstrates tapping from the eyebrow to the chin"
        className="mx-auto max-h-[53dvh] w-full rounded-2xl bg-slate-950 object-contain"
        onTimeUpdate={event => {
          const t = event.currentTarget.currentTime;
          setActive(chapters.filter(chapter => chapter.start <= t).length - 1);
        }}
      />
      <div className="flex flex-wrap gap-1.5 py-3" aria-label="Jump to a tapping point">
        {chapters.map(({ label, start }, i) => (
          <button
            key={label}
            aria-pressed={i === active}
            className={`rounded-lg px-2.5 py-2 text-xs font-semibold ${i === active ? 'bg-brand-600 text-white' : 'bg-serene-mist text-brand-800'}`}
            onClick={() => {
              const player = video.current!;
              player.currentTime = start;
              void player.play().catch(() => {});
            }}
          >{label}</button>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2">
        <a className="text-xs text-serene-muted underline" href="https://www.pexels.com/video/a-woman-having-an-eft-session-8426294/" target="_blank" rel="noreferrer">
          Leeloo The First · Pexels
        </a>
        <label className="flex items-center gap-2 py-2 text-xs font-medium">
          <input type="checkbox" checked={slow} onChange={event => {
            setSlow(event.target.checked);
            video.current!.playbackRate = event.target.checked ? .5 : 1;
          }} />
          Half speed
        </label>
      </div>
    </dialog>
  );
}
