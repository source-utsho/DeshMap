// The words of a code message (SPEC B12, PLAN §2 i). The text is one SMS segment of GSM letters,
// so it costs one message and arrives whole; its last line is "@<host> #<code>", the form Chrome on
// Android reads to offer the code (WebOTP), after an empty line. No message holds a link: a code is
// typed, never clicked. The email says the same in Bangla and English.

import type { CodeWay, Env, OutMessage } from './index';

/** The host of DESHMAP_ORIGIN, lower-cased, without scheme, port or path; "localhost" without one. */
export function smsHost(origin: string | undefined): string {
  if (!origin) return 'localhost';
  try {
    return new URL(origin).hostname.toLowerCase() || 'localhost';
  } catch {
    return 'localhost';
  }
}

export function codeText(code: string, host: string): string {
  return `DeshMap code: ${code}. Valid for 10 minutes. DeshMap never asks for this code by phone.\n\n@${host} #${code}`;
}

export function codeEmail(code: string): { subject: string; text: string } {
  return {
    subject: `DeshMap কোড ${code} · DeshMap code ${code}`,
    text: [
      `আপনার DeshMap কোড: ${code}`,
      'কোডটি ১০ মিনিট কাজ করবে। DeshMap কখনো ফোন করে এই কোড চায় না, কাউকে বলবেন না।',
      'আপনি কোড না চাইলে এই ইমেইলটি মুছে দিন।',
      '',
      `Your DeshMap code: ${code}`,
      'It works for 10 minutes. DeshMap never asks for this code by phone, so do not tell it to anyone.',
      'If you did not ask for a code, delete this email.',
      '',
    ].join('\n'),
  };
}

/** The message for a way: the text for a number, the email for an address. */
export function codeMessage(way: CodeWay, to: string, code: string, env: Env = process.env): OutMessage {
  if (way === 'mobile') return { way, to, text: codeText(code, smsHost(env.DESHMAP_ORIGIN)), code };
  return { way, to, ...codeEmail(code), code };
}

// GSM 03.38 basic character set. The extension letters ([ ] { } ~ ^ | \ €) count twice, and
// anything outside it turns the whole message into UCS-2 with 70 letters a segment.
const GSM_BASIC = new Set(
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà',
);

/** True when the text fits one SMS segment: GSM basic letters only, at most 160 of them. */
export function oneSmsSegment(text: string): boolean {
  const letters = [...text];
  return letters.length <= 160 && letters.every((c) => GSM_BASIC.has(c));
}
