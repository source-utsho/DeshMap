#!/usr/bin/env python3
"""Legacy 8-bit Bangla in the LGED 2005 school survey -> Unicode Bangla (docs/LOCATE.md "The gazetteer").

The survey's Bangla names (SCH_B_ADDR, about 24,700 rows) are NOT in the Bijoy (SutonnyMJ) layout
the warehouse's own converter reads: there the vowel sign aa is 'v', ka 'K', ra 'i'; here aa is the
soft hyphen (0xAD), ka 'L', ra 'l', i-kar '›' (0x9B), ii-kar 'œ' (0x9C). The layout could not be named
(no font table of it was found); it was worked out from the 13,728 rows that carry both an English
and a Bangla name, and is scored on them by bijoy_test.py: the consonant skeleton of the decoded
Bangla (dm_bn_skel) agrees with that of the English name (dm_skel) on 94.9% of them (95% of
government primary schools).

Some glyphs share one byte, as if a high bit had been lost on the way into the DBF: 's' is both
ড় and ত্ত, 'o' both ল্ল and ষ, 'E' / 'I' / 'A' both the vowels উ / ই / অ and the signs ্র / ্র / ্ন,
'_' both ৈ and the half ন্. Context decides where it can (a sign after a consonant, ত্ত in উত্তর,
ন্ before দ ট ত ঠ ড); otherwise the commoner reading wins. So a decoded name is good for matching
by skeleton and for reading, not for printing as LGED's own spelling without a check: rows whose
conversion leaves an unknown byte or a broken cluster are marked not ok (`valid`), and the
gazetteer then keeps only the Latin name (flag legacy_converted is set on the others).

Byte values are read as the warehouse stored them: the DBF bytes decoded as cp1252 (so 0x9B is
'›'), with the bytes cp1252 leaves undefined (0x81, 0x8D, 0x8F, 0x90, 0x9D) kept as those code points.

    python3 -I etl/gz/bijoy.py <column> < in.csv > out.csv    # adds <column>_bn and <column>_bn_ok
"""
import csv
import re
import sys

# One legacy character -> Unicode. 'REPH' is the reph written after its consonant (moved in front).
TABLE = {
    '\xad': 'া', 'l': 'র', '›': 'ি', 'f': 'প', 'h': 'ব', 'm': 'ল', 'j': 'ম', '\x0f': 'ু', 'e': 'ন',
    'x': 'ঃ', ':': 'ঃ', 'L': 'ক', 'c': 'দ', '-': 'ে', 'r': 'ে', 'œ': 'ী', 'S': 'জ', 's': 'ড়', 'u': 'য়',
    'p': 'স', 'N': 'গ', 'a': 'ত', 'q': 'হ', 'Q': 'চ', 'n': 'শ', 'E': 'উ', 'D': '্র', 'V': 'ট',
    'M': 'খ', 'C': 'ই', 'H': 'এ', 'B': 'আ', 'A': 'অ', 'w': 'ং', 'X': 'ড', '¥': 'REPH', '¦': 'ৃ',
    'R': 'ছ', 'Z': 'ণ', 'i': 'ভ', '%': 'ঙ্গ', 'd': 'ধ', 'g': 'ফ', 'J': 'ও', 'y': 'ঁ', 'v': 'ৎ',
    'k': 'য', '—': 'ষ্ঠ', 'T': 'ঝ', 'I': 'ই', '¨': 'ন্ত', '¯': '্র', 'U': 'স্ত', '\x90': '্য',
    'W': 'ঠ', '\x15': 'ূ', 'ø': 'ৈ', '~': 'ৈ', '\x81': 'স্ব', 'O': 'ঘ', 'Ý': 'ু', '\x9d': 'ু',
    'b': 'থ', 'o': 'ল্ল', '€': 'ম্', '‚': 'ফ্র', 'ƒ': 'দ্র', '`': 'গ', 'Y': 'ঢ', 't': 'ড়',
    '^': 'ঙ্ক', '“': 'ল্ড', '\x8f': 'স্', 'Ž': '্ব', 'Œ': '্ব', '’': '্ব', '>': 'ত্থ', '<': 'জ্জ',
    '£': 'স্ক', 'Ø': 'ক্ত', 'ú': 'ষ্ণ', 'ý': '্র', 'æ': 'চ্চ', '™': 'ষ্প', '”': 'শু', '„': 'ন্ড',
    '…': 'দ্ব', '‰': '্দ', '†': 'ন্ধ', 'ñ': '্য', '¤': 'ম্ভ', '®': 'ষ্', '‘': 'জ্ঞ', '"': 'ঞ্জ',
    "'": 'ঞ্চ', 'G': 'ঋ', 'K': 'ঐ', 'P': 'ঔ', 'F': 'ঊ', 'š': 'দ্দ', 'z': '', 'ö': '',
    '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪', '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯',
    ',': ',', '.': '.', '(': '(', ')': ')', '/': '/', ' ': ' ', '\n': ' ', '[': '', ']': '', '+': '',
    '&': '&',
}
# Two legacy characters that make one conjunct (checked before the one-character table).
DIGRAPH = {'OQ': ['শ্চ'], 'sý': ['ক্ত'], 'oý': ['ক্র'], 'oú': ['ষ্ণ'], 'rœ': ['ক্ষ্ম', 'ী'],
           'rE': ['ক্ষ্ম'], 'A\xad': ['আ']}
# Legacy characters that end in a consonant: after one of these E / I / A are signs, not vowels.
CONS_CH = set('lfhmjeLcSspNaqQnVMXRZidgkTWbYtoO\x81U¨„…†€‚ƒ%^£Ø™æ¤š—ú"\'')
PHALA_CH = set('DI¯ýŽ\x90')
PRE = ('ি', 'ে', 'ৈ')
CONS = set('কখগঘঙচছজঝঞটঠডঢণতথদধনপফবভমযরলশষসহড়ঢ়য়ৎ')
VOWEL_SIGNS = set('ািীুূৃেৈোৌ')
INDEP = set('অআইঈউঊঋএঐওঔ')


def _is_cons(s):
    return bool(s) and s[-1] in CONS


def _is_half(s):
    return bool(s) and s.endswith('্')


def _is_phala(s):
    return len(s) > 1 and s.startswith('্')


def _tokens(t):
    toks, unknown, i = [], 0, 0
    while i < len(t):
        ch = t[i]
        nx = t[i + 1] if i + 1 < len(t) else ''
        pv = t[i - 1] if i > 0 else ''
        dg = DIGRAPH.get(ch + nx)
        if dg is not None:
            toks.extend(dg)
            i += 2
            continue
        # (not when the consonant before already has a pre-base vowel sign: কমিউনিটি)
        if ch in 'EIA' and pv and (pv in CONS_CH or pv in PHALA_CH) and not (i >= 2 and t[i - 2] in '›-rø~'):
            u = {'E': '্র', 'I': '্র', 'A': '্ন'}[ch]
        elif ch == 'r' and pv == '›':
            u = 'ক্ষ'          # "›r" is ক্ষি (দক্ষিণ)
        elif ch == 's' and pv == 'E' and (i < 2 or t[i - 2] in ' 0123456789w'):
            u = 'ত্ত'          # উত্তর
        elif ch == '_' and nx and nx in 'cVaWX':
            u = 'ন্'
        elif ch == '_':
            u = 'ৈ'
        elif ch == '¦' and nx in (' ', '') and pv in CONS_CH:
            u = 'REPH'         # পূর্ব written with ¦ at the end of the word
        elif ch == '.' and nx and nx not in ' .,()':
            u = 'গু'
        else:
            u = TABLE.get(ch)
        if u is None:
            unknown += 1
            u = '�'
        toks.append(u)
        i += 1
    return toks, unknown


def decode(t):
    """Legacy string -> (Unicode Bangla, number of bytes that could not be read)."""
    toks, unknown = _tokens(t)
    # reph: in front of the consonant cluster it was written after (skipping vowel signs)
    out = []
    for u in toks:
        if u != 'REPH':
            out.append(u)
            continue
        j = len(out) - 1
        while j >= 0 and not _is_cons(out[j]) and not _is_phala(out[j]) and out[j] != ' ':
            j -= 1
        while j > 0 and (_is_phala(out[j]) or _is_half(out[j - 1])):
            j -= 1
        if j >= 0 and out[j] != ' ':
            out.insert(j, 'র্')
        else:
            unknown += 1
    toks = out
    # pre-base vowel signs are written before their cluster: move them after it
    res, i = [], 0
    while i < len(toks):
        u = toks[i]
        if u in PRE:
            k = i + 1
            while k < len(toks) and _is_half(toks[k]):
                k += 1
            if k < len(toks) and _is_cons(toks[k]):
                k += 1
                while k < len(toks) and (_is_phala(toks[k]) or (_is_half(toks[k - 1]) and _is_cons(toks[k]))):
                    k += 1
                cluster, v = ''.join(toks[i + 1:k]), u
                if u == 'ে' and k < len(toks) and toks[k] == 'া':
                    v, k = 'ো', k + 1
                res.append(cluster + v)
                i = k
                continue
            unknown += 1
        res.append(u)
        i += 1
    s = ''.join(res).replace('ঁা', 'াঁ').replace('অা', 'আ')
    return re.sub(r'\s+', ' ', s).strip(), unknown


def valid(s, unknown=0):
    """A decoded name that reads as Bangla: no unread byte, no vowel sign or hasanta without its
    consonant, no sign doubled, some Bangla letter in it."""
    if unknown or not s or '�' in s:
        return False
    if not any(c in CONS or c in INDEP for c in s):
        return False
    for w in s.split():
        if w[0] in VOWEL_SIGNS or w[0] == '্' or w[0] in 'ঁংঃ' and len(w) > 1:
            return False
        if w.endswith('্'):
            return False
        for a, b in zip(w, w[1:]):
            if a in VOWEL_SIGNS and b in VOWEL_SIGNS:
                return False
            if a == '্' and b not in CONS:
                return False
            if a in INDEP and b in VOWEL_SIGNS:
                return False
    return True


def main(argv):
    if len(argv) != 2:
        sys.stderr.write(__doc__)
        return 2
    col = argv[1]
    csv.field_size_limit(1 << 30)
    rd = csv.DictReader(sys.stdin)
    if col not in (rd.fieldnames or []):
        sys.stderr.write('bijoy.py: no column %s\n' % col)
        return 2
    wr = csv.DictWriter(sys.stdout, fieldnames=list(rd.fieldnames) + [col + '_bn', col + '_bn_ok'], lineterminator='\n')
    wr.writeheader()
    for r in rd:
        v = r[col]
        if v:
            s, unk = decode(v)
            r[col + '_bn'] = s
            r[col + '_bn_ok'] = 't' if valid(s, unk) else 'f'
        else:
            r[col + '_bn'] = ''
            r[col + '_bn_ok'] = ''
        wr.writerow(r)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
