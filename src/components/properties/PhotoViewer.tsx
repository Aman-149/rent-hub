import React, { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { mediaUrl } from '../../services/api';
import { PropertyImage } from '../../types';
import { Modal } from '../common/Modal';

interface PhotoViewerProps {
  images: PropertyImage[];
  index: number;
  title: string;
  onChange: (index: number) => void;
  onClose: () => void;
}

const MIN_SWIPE = 50;

/** Full-screen photos. Arrow keys, buttons or a swipe move between them. */
export const PhotoViewer: React.FC<PhotoViewerProps> = ({ images, index, title, onChange, onClose }) => {
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const many = images.length > 1;
  const step = (by: number) => onChange((index + by + images.length) % images.length);

  useEffect(() => {
    if (!many) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    };
    document.addEventListener('keydown', handleKey);
    // Load the neighbors now, so moving on is instant.
    for (const by of [1, -1]) {
      new Image().src = mediaUrl(images[(index + by + images.length) % images.length].imageUrl);
    }
    return () => document.removeEventListener('keydown', handleKey);
  }, [index, images]);

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start || !many) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > MIN_SWIPE && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
  };

  const image = images[index];
  const button = 'flex items-center justify-center w-11 h-11 rounded-full bg-black/60 hover:bg-black/80 text-white transition-colors focus-visible:outline-white';

  return (
    <Modal
      label={`Photos of ${title}`}
      onClose={onClose}
      overlayClassName="bg-black/95"
      className="relative w-full h-dvh flex flex-col text-white"
    >
      <div className="flex items-center justify-between p-3 sm:p-4 shrink-0">
        <span aria-live="polite" className="text-sm font-semibold px-2">
          {index + 1} / {images.length}
        </span>
        <button type="button" onClick={onClose} aria-label="Close photos" className={button}>
          <X className="w-5 h-5" />
        </button>
      </div>

      <div
        className="relative flex-1 min-h-0 flex items-center justify-center px-2 sm:px-20"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        onTouchStart={(e) => {
          // Two fingers means zooming, not swiping.
          swipeStart.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
        }}
        onTouchEnd={handleTouchEnd}
      >
        <img
          key={image.imageUrl}
          src={mediaUrl(image.imageUrl)}
          alt={image.caption || `${title}, photo ${index + 1}`}
          className="max-w-full max-h-full object-contain rounded-lg"
        />
        {many && (
          <>
            <button type="button" onClick={() => step(-1)} aria-label="Previous photo" className={`${button} absolute left-3 top-1/2 -translate-y-1/2`}>
              <ChevronLeft className="w-6 h-6" />
            </button>
            <button type="button" onClick={() => step(1)} aria-label="Next photo" className={`${button} absolute right-3 top-1/2 -translate-y-1/2`}>
              <ChevronRight className="w-6 h-6" />
            </button>
          </>
        )}
      </div>

      <p className="min-h-14 p-4 text-center text-sm shrink-0">{image.caption}</p>
    </Modal>
  );
};
