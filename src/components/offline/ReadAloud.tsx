'use client';

// Read aloud (docs/SPEC.md §11): the browser's own speech, in the page's language. Shown only where
// the device has a voice for it (Bangla: bn-BD first, src/lib/offline/speech.ts pickVoice); nothing
// is sent anywhere. For the work page:
//
//   <ReadAloud text={workSpeechText(work.card, lang, headline)} />
//
// (src/lib/offline/speech.ts), or any text the page wants read.

import { Square, Volume2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import type { Lang } from '@/lib/i18n';
import { pickVoice, speechChunks } from '@/lib/offline/speech';

export interface ReadAloudProps {
  /** What to read, in the page's language. */
  text: string;
  className?: string;
}

function subscribeVoices(onChange: () => void): () => void {
  if (typeof speechSynthesis === 'undefined') return () => {};
  // Voices load late (Chrome fills the list after the first call).
  speechSynthesis.addEventListener('voiceschanged', onChange);
  return () => speechSynthesis.removeEventListener('voiceschanged', onChange);
}

let lastList: SpeechSynthesisVoice[] = [];
let lastKey = '';
function voicesSnapshot(): SpeechSynthesisVoice[] {
  if (typeof speechSynthesis === 'undefined') return lastList;
  const now = speechSynthesis.getVoices();
  // The same array while the voices are the same, as useSyncExternalStore asks (browsers may hand
  // out new objects for the same voices on every call).
  const key = now.map((v) => `${v.voiceURI}|${v.lang}|${v.name}`).join('\n');
  if (key !== lastKey) {
    lastKey = key;
    lastList = now;
  }
  return lastList;
}
const NO_VOICES: SpeechSynthesisVoice[] = [];
const noVoices = (): SpeechSynthesisVoice[] => NO_VOICES;

function useVoice(lang: Lang): SpeechSynthesisVoice | null {
  const voices = useSyncExternalStore(subscribeVoices, voicesSnapshot, noVoices);
  return pickVoice(voices, lang);
}

export function ReadAloud({ text, className }: ReadAloudProps) {
  const { lang, t } = useI18n();
  const voice = useVoice(lang);
  const [speaking, setSpeaking] = useState(false);
  const run = useRef(0);

  const stop = useCallback(() => {
    run.current++;
    speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  const start = useCallback(() => {
    if (!voice) return;
    speechSynthesis.cancel();
    const id = ++run.current;
    const chunks = speechChunks(text);
    chunks.forEach((chunk, i) => {
      const utterance = new SpeechSynthesisUtterance(chunk);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = 0.95;
      if (i === chunks.length - 1) utterance.onend = () => run.current === id && setSpeaking(false);
      utterance.onerror = () => run.current === id && setSpeaking(false);
      speechSynthesis.speak(utterance);
    });
    setSpeaking(chunks.length > 0);
  }, [text, voice]);

  // Leaving the page stops the reading: it is about this page.
  useEffect(() => {
    const leave = () => speechSynthesis.cancel();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    };
  }, []);

  if (!voice || !text.trim()) return null;
  return (
    <Button
      variant="outline"
      onClick={speaking ? stop : start}
      aria-pressed={speaking}
      icon={speaking ? <Square aria-hidden className="size-4 fill-current" /> : <Volume2 aria-hidden className="size-5" />}
      data-testid="read-aloud"
      data-voice={voice.lang}
      className={className}
    >
      {t(speaking ? 'offline.readAloud.stop' : 'offline.readAloud.play')}
    </Button>
  );
}
