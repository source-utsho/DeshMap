import { describe, expect, it } from 'vitest';
import {
  checkDisplayName,
  checkPublicName,
  checkReportText,
  cleanLine,
  cleanReason,
  cleanText,
  clipLine,
  clipLetters,
  defaultPhotoTag,
  distanceMeters,
  letterCount,
  MAX_REPORT_LETTERS,
  mediaAccess,
  mediaCacheControl,
  pinInBangladesh,
  roundCoord,
} from './rules';
import { contributionBody, moderationBody } from './bodies';

describe('cleanText', () => {
  it('normalises to NFC, so য় is always written the same way, and unifies newlines', () => {
    // U+09DF is excluded from composition: NFC writes it as য + nukta, the form most of the data uses.
    expect(cleanText('য়')).toBe('য়');
    expect(cleanText('য়')).toBe('য়');
    expect(cleanText('a\r\nb\rc')).toBe('a\nb\nc');
  });

  it('removes control and direction-override characters but keeps ZWJ/ZWNJ that Bangla needs', () => {
    expect(cleanText('abc‮gnp.exe')).toBe('abcgnp.exe');
    expect(cleanText('a\u0000b\u0007c​d﻿')).toBe('abcd');
    expect(cleanText('র‍য')).toBe('র‍য');
    expect(cleanText('ক‌ষ')).toBe('ক‌ষ');
  });

  it('trims line ends and collapses runs of blank lines', () => {
    expect(cleanText('  one  \n\n\n\n two\t \n')).toBe('one\n\n two');
  });

  it('keeps markup as plain characters: it is shown as text, never as HTML', () => {
    expect(cleanText('<img src=x onerror=alert(1)>')).toBe('<img src=x onerror=alert(1)>');
  });

  it('cleanLine makes one line', () => {
    expect(cleanLine(' রহিম \n  উদ্দিন ')).toBe('রহিম উদ্দিন');
  });
});

describe('letters', () => {
  it('counts a Bangla conjunct as one letter', () => {
    expect(letterCount('ক্ষ')).toBe(1);
    expect([...'ক্ষ'].length).toBe(3);
    // Unicode 15.1 keeps a conjunct with its vowel sign: রা + স্তা.
    expect(letterCount('রাস্তা')).toBe(2);
    expect(letterCount('road')).toBe(4);
  });

  it('clips by letters without cutting a conjunct', () => {
    expect(clipLetters('রাস্তা ভাঙা', 2)).toBe('রাস্তা');
    expect(clipLetters('রাস্তা ভাঙা', 1)).toBe('রা');
    expect(clipLetters('abc', 10)).toBe('abc');
  });
});

describe('clipLine', () => {
  it('fits a column measured in code points without cutting a conjunct', () => {
    const long = 'ক্ষ'.repeat(400);
    const reason = cleanReason(long);
    expect([...reason].length).toBeLessThanOrEqual(500);
    expect(reason).toBe('ক্ষ'.repeat(166));
    expect(clipLine('  e2e \n moderator  ', 40, 60)).toBe('e2e moderator');
    expect(clipLine('x'.repeat(100), 40, 60)).toBe('x'.repeat(40));
  });
});

describe('checkReportText', () => {
  it('accepts up to 500 letters after cleaning, refuses empty and longer', () => {
    expect(checkReportText('   ')).toEqual({ ok: false, reason: 'empty' });
    expect(checkReportText('ক্ষ'.repeat(MAX_REPORT_LETTERS))).toEqual({ ok: true, text: 'ক্ষ'.repeat(MAX_REPORT_LETTERS) });
    expect(checkReportText('ক'.repeat(MAX_REPORT_LETTERS + 1))).toEqual({ ok: false, reason: 'too_long' });
    expect(checkReportText(' কাজ বন্ধ ‮')).toEqual({ ok: true, text: 'কাজ বন্ধ' });
  });
});

describe('checkDisplayName', () => {
  it('takes 2–40 letters on one line with at least one letter or digit', () => {
    expect(checkDisplayName(' রহিম\nউদ্দিন ')).toEqual({ ok: true, text: 'রহিম উদ্দিন' });
    expect(checkDisplayName('a')).toEqual({ ok: false, reason: 'too_short' });
    expect(checkDisplayName('...')).toEqual({ ok: false, reason: 'too_short' });
    expect(checkDisplayName('')).toEqual({ ok: false, reason: 'empty' });
    expect(checkDisplayName('x'.repeat(41))).toEqual({ ok: false, reason: 'too_long' });
    // 30 conjuncts are 30 letters but 90 code points: more than the column holds.
    expect(checkDisplayName('ক্ষ'.repeat(30))).toEqual({ ok: false, reason: 'too_long' });
  });
});

describe('checkPublicName', () => {
  it('takes an ordinary name as checkDisplayName does', () => {
    expect(checkPublicName(' রহিম\nউদ্দিন ')).toEqual({ ok: true, text: 'রহিম উদ্দিন' });
    expect(checkPublicName('Desh Rahman')).toEqual({ ok: true, text: 'Desh Rahman' });
    expect(checkPublicName('Mapmaker')).toEqual({ ok: true, text: 'Mapmaker' });
    expect(checkPublicName('দেশপ্রেমিক')).toEqual({ ok: true, text: 'দেশপ্রেমিক' });
    // "admin" across two words is in many real names.
    for (const real of ['Muhammad Mintu', 'Ahmad Minhaz', 'Mohammad Minhaj', 'মোহাম্মদ মিন্টু', 'আহমদ মিনহাজ', 'Ramesh Mapu']) {
      expect(checkPublicName(real), real).toEqual({ ok: true, text: real });
    }
    expect(checkPublicName('a')).toEqual({ ok: false, reason: 'too_short' });
    expect(checkPublicName('x'.repeat(41))).toEqual({ ok: false, reason: 'too_long' });
  });

  // Review of C1: a word boundary hid a match when the whole name was folded with spaces removed.
  it.each([
    // the reviewer's five
    'Rajdesh Mapa',
    'Sadesh Mapan',
    'Nodesh Mapi',
    'সুদেশ মপা',
    'আদমনগর',
    // made-up combinations of common given names and surnames, Latin
    'Rahim Uddin',
    'Karim Mia',
    'Nasrin Akter',
    'Shahida Begum',
    'Fatema Khatun',
    'Mizanur Rahman',
    'Sumon Das',
    'Dipankar Das',
    'Debashish Mondal',
    'Madhuri Roy',
    'Adnan Mahmud',
    'Ahmed Minhaz',
    'Mridul Dey',
    'Moushumi Akter',
    'Tanvir Hasan',
    'Desh Mapu',
    'Edmund Gomes',
    'A. K. M. Rahman',
    // the same in Bangla
    'রহিম উদ্দিন',
    'করিম মিয়া',
    'নাসরিন আক্তার',
    'শাহিদা বেগম',
    'মিজানুর রহমান',
    'সুমন দাস',
    'দীপঙ্কর দাস',
    'দেবাশীষ মণ্ডল',
    'মাধুরী রায়',
    'আদনান মাহমুদ',
    'মৌসুমী আক্তার',
    'এডমন্ড গোমেজ',
    // place-like names
    'Adamdighi',
    'Modhupur',
    'Deshbandhu',
    'Madaripur',
    'Dinajpur',
    'আদমদীঘি',
    'মধুপুর',
    'দেশবন্ধু',
    'মাদারীপুর',
    'দশমীপুর',
  ])('passes the ordinary name %s', (real) => {
    expect(checkPublicName(real)).toEqual({ ok: true, text: real });
  });

  it('refuses a name that claims to be DeshMap or its moderators, in any close form', () => {
    const reserved = [
      'DeshMap',
      'deshmap',
      'DESHMAP',
      'Desh Map',
      'Desh-Map',
      'D e s h m a p',
      'DeshMap AI',
      'Deshmap Official',
      'D3shMap',
      'De$hMap',
      'Deeshmaap',
      'Dеshмap', // Cyrillic е and м
      'Ｄｅｓｈｍａｐ', // full-width
      'Désh Máp',
      'দেশম্যাপ',
      'দেশ ম্যাপ',
      'দেশম্যাপ এআই',
      'দেসম্যাপ',
      'ডেশম্যাপ',
      'Moderator',
      'MODERATOR',
      'm0derat0r',
      'DeshMap moderator',
      'মডারেটর',
      'মোডারেটর',
      'Admin',
      'অ্যাডমিন',
      'এডমিন',
      'D e s h M a p',
      'DeshMap Team',
      'DeshMapOfficial',
      'deshmapofficial',
      'deshmap_support',
      'TheDeshMap',
      'Site admin',
      'admin123',
      'AdmIn',
      'Adm1n',
      'Admln',
      '@dmin',
      'M0derat0r',
      'Moderators',
      'Mode-rator',
      // mixed scripts and the obvious look-alikes
      'ডেশ Map',
      'Desh ম্যাপ',
      'দেশMap',
      'DɛshMap',
      'De5h Map',
      'D3sh M@p',
      'দেশ মাপ',
    ];
    for (const name of reserved) expect(checkPublicName(name), name).toEqual({ ok: false, reason: 'reserved' });
  });

  it('checks the length before the reserved words', () => {
    expect(checkPublicName('')).toEqual({ ok: false, reason: 'empty' });
  });
});

describe('pins', () => {
  it('must lie in Bangladesh', () => {
    expect(pinInBangladesh([90.5933, 24.1047])).toBe(true);
    expect(pinInBangladesh([92.3, 20.62])).toBe(true); // St Martin's
    expect(pinInBangladesh([88.36, 22.57 + 5])).toBe(false);
    expect(pinInBangladesh([0, 0])).toBe(false);
    expect(pinInBangladesh([Number.NaN, 24])).toBe(false);
  });

  it('measures distance and rounds coordinates', () => {
    expect(Math.round(distanceMeters([90.4, 23.8], [90.4, 23.9]))).toBe(11_120);
    expect(distanceMeters([90.4, 23.8], [90.4, 23.8])).toBe(0);
    expect(roundCoord(90.123456789)).toBe(90.123457);
  });
});

describe('defaultPhotoTag', () => {
  it('follows the work’s stage', () => {
    expect(defaultPhotoTag('planned')).toBe('before');
    expect(defaultPhotoTag('tender_open')).toBe('before');
    expect(defaultPhotoTag('under_way')).toBe('during');
    expect(defaultPhotoTag('overdue')).toBe('during');
    expect(defaultPhotoTag('completion_unpublished')).toBe('during');
    expect(defaultPhotoTag('completed')).toBe('after');
  });
});

describe('mediaAccess', () => {
  const base = { removed: false, isAuthor: false, isAdmin: false };
  it('shows approved photos to everyone, unless a moderator took that photo down', () => {
    expect(mediaAccess({ ...base, contributionStatus: 'approved' })).toBe('public');
    expect(mediaAccess({ ...base, contributionStatus: 'approved', removed: true })).toBe('none');
  });

  it('shows anything else only to its author and to moderators, never cached for others', () => {
    for (const status of ['pending', 'rejected', 'removed', null] as const) {
      expect(mediaAccess({ ...base, contributionStatus: status })).toBe('none');
      expect(mediaAccess({ ...base, contributionStatus: status, isAuthor: true })).toBe('private');
      expect(mediaAccess({ ...base, contributionStatus: status, isAdmin: true })).toBe('private');
    }
    expect(mediaAccess({ ...base, contributionStatus: 'approved', removed: true, isAuthor: true })).toBe('private');
    expect(mediaAccess({ ...base, contributionStatus: 'withdrawn', isAuthor: true })).toBe('none');
  });
});

describe('request bodies', () => {
  it('accepts the three kinds and refuses the rest', () => {
    expect(contributionBody.safeParse({ kind: 'pin', recordId: 'T-1', lng: 90.1, lat: 24.1, zoom: 16 }).success).toBe(true);
    expect(contributionBody.safeParse({ kind: 'report', recordId: 'T-1', category: 'stopped', text: 'কাজ বন্ধ' }).success).toBe(true);
    expect(contributionBody.safeParse({ kind: 'photos', recordId: 'T-1', photos: [{ mediaId: 'a'.repeat(22), tag: 'during' }] }).success).toBe(true);
    expect(contributionBody.safeParse({ kind: 'report', recordId: 'T-1', category: 'bribe', text: 'x' }).success).toBe(false);
    expect(contributionBody.safeParse({ kind: 'photos', recordId: 'T-1', photos: [] }).success).toBe(false);
    expect(contributionBody.safeParse({ kind: 'photos', recordId: 'T-1', photos: Array.from({ length: 5 }, (_, i) => ({ mediaId: String(i).repeat(22), tag: 'after' })) }).success).toBe(false);
    expect(contributionBody.safeParse({ kind: 'photos', recordId: 'T-1', photos: [{ mediaId: 'a'.repeat(22), tag: 'after' }, { mediaId: 'a'.repeat(22), tag: 'before' }] }).success).toBe(false);
    expect(contributionBody.safeParse({ kind: 'photos', recordId: 'T-1', photos: [{ mediaId: '../../etc/passwd', tag: 'after' }] }).success).toBe(false);
    expect(contributionBody.safeParse({ kind: 'pin', recordId: 'T-1', lng: 'x', lat: 24, zoom: 16 }).success).toBe(false);
  });

  it('a moderator gives a reason for anything but approval', () => {
    expect(moderationBody.safeParse({ contributionId: '12', action: 'approve' }).success).toBe(true);
    expect(moderationBody.safeParse({ contributionId: '12', action: 'reject' }).success).toBe(false);
    expect(moderationBody.safeParse({ contributionId: '12', action: 'reject', reason: '  ' }).success).toBe(false);
    expect(moderationBody.safeParse({ contributionId: '12', action: 'remove', reason: 'shows_people' }).success).toBe(true);
    expect(moderationBody.safeParse({ contributionId: '0', action: 'approve' }).success).toBe(false);
  });
});

// Review round 1 (9 Dec 2026): pages that only need these rules shipped zod, whose eval probe the
// production CSP refused on every visit to /me, /contribute and /admin.
describe('the rules the pages share', () => {
  it('do not bring zod with them', async () => {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync(new URL('./rules.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/from 'zod'/);
  });
});

describe('mediaCacheControl', () => {
  // Review round 3: a year and "immutable" kept a taken-down photo in every browser that saw it.
  it('lets an approved photo be kept an hour, never for good', () => {
    expect(mediaCacheControl('public')).toBe('private, max-age=3600, must-revalidate');
    expect(mediaCacheControl('public')).not.toMatch(/immutable|31536000|public/);
  });
  it('keeps a waiting photo out of every cache', () => {
    expect(mediaCacheControl('private')).toBe('private, no-store');
  });
});
