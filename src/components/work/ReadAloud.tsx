'use client';

// "Read aloud" (docs/SPEC.md §3, §11): the browser's own speech synthesis reads the work's summary.
// Shown only when the device has a voice for the page's language (bn-BD for Bangla); otherwise it
// renders nothing, because a Bangla text read by an English voice is noise. Nothing leaves the device.

import { Square, Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';

export interface ReadAloudProps {
  /** The text to read, already in the page's language. */
  text: string;
  /** "bn" or "en". */
  lang: string;
  startLabel: string;
  stopLabel: string;
  className?: string;
}

function voiceFor(lang: string): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  const want = lang === 'bn' ? ['bn-BD', 'bn-IN', 'bn'] : ['en-GB', 'en-IN', 'en-US', 'en'];
  for (const tag of want) {
    const hit = voices.find((v) => v.lang.replace('_', '-').toLowerCase().startsWith(tag.toLowerCase()));
    if (hit) return hit;
  }
  return null;
}

export function ReadAloud({ text, lang, startLabel, stopLabel, className }: ReadAloudProps) {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    // Voices arrive asynchronously on Chrome; the event fires when they do.
    const pick = () => setVoice(voiceFor(lang));
    pick();
    synth.addEventListener('voiceschanged', pick);
    return () => {
      synth.removeEventListener('voiceschanged', pick);
      synth.cancel();
    };
  }, [lang]);

  if (!voice) return null;

  const toggle = () => {
    const synth = window.speechSynthesis;
    if (speaking) {
      synth.cancel();
      setSpeaking(false);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = 0.95;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    synth.cancel();
    synth.speak(utterance);
    setSpeaking(true);
  };

  return (
    <Button
      variant="ghost"
      icon={speaking ? <Square aria-hidden className="size-4" /> : <Volume2 aria-hidden className="size-5" />}
      onClick={toggle}
      aria-pressed={speaking}
      className={className}
      data-testid="read-aloud"
    >
      {speaking ? stopLabel : startLabel}
    </Button>
  );
}
