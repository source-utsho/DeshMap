'use client';

// The official title in a story's first part, clamped to three lines with a "more" button when it is
// longer (docs/DESIGN.md "Stories", as built): LGED and Zilla Parishad titles that list a dozen
// sites made the part 1,200-1,700 px tall on a 562 px stage. The button keeps its own tap (it is a
// button: StoryViewer's tap zones leave it alone).

import { useLayoutEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';

export function StoryOriginalTitle({ text, lang, label }: { text: string; lang: 'bn' | 'en'; label: string }) {
  const { t } = useI18n();
  const box = useRef<HTMLParagraphElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);

  // Measured, not counted: the clamp depends on the screen's width and the script.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || open) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [open]);

  return (
    <div className="flex flex-col items-start" data-testid="story-original">
      <p ref={box} id="story-original-title" className={open ? 'text-small break-words text-muted' : 'clamp-3 text-small break-words text-muted'}>
        <span className="sr-only">{label}: </span>
        <span lang={lang}>{text}</span>
      </p>
      {(long || open) && (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="story-original-title"
          className="tap -my-1 inline-flex items-center text-small font-medium text-accent"
          data-testid="story-original-more"
        >
          {open ? t('story.title.less') : t('story.title.more')}
        </button>
      )}
    </div>
  );
}
