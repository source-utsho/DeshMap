#!/usr/bin/env python3
"""Tests of bijoy.py on names from the LGED 2005 school survey (public school names; the English
name the survey gives beside each is in the comment). The agreement over the whole survey (decoded
skeleton against the English name, >= 84% by its strict test) is checked by etl/gz/check.sql on
every load.

    python3 -I -B etl/gz/bijoy_test.py
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bijoy import decode, valid  # noqa: E402


def d(t):
    return decode(t)[0]


class Decode(unittest.TestCase):
    def test_plain_letters(self):
        self.assertEqual(d('eNlh\xadsœ'), 'নগরবাড়ী')              # NAGAR BARI
        self.assertEqual(d('L\xad›Wl\xad'), 'কাঠিরা')                # KATHIRA: pre-base i-kar moved
        self.assertEqual(d('q\xadV'), 'হাট')

    def test_e_and_o_kar(self):
        self.assertEqual(d('p\xad-q-hl'), 'সাহেবের')                 # SAHEBER
        self.assertEqual(d('-R\xadV'), 'ছোট')                       # CHOTA: e-kar + aa = o-kar
        self.assertEqual(d('Ql rj\xadq\xad€jc A\xadmœ'), 'চর মোহাম্মদ আলী')

    def test_reph_moves_in_front(self):
        self.assertEqual(d('f\x15h¥'), 'পূর্ব')                     # PURBO
        self.assertEqual(d('dj¥-cqœ'), 'ধর্মদেহী')                  # DHARMODEHI
        self.assertEqual(d('f\x15h¦'), 'পূর্ব')                     # ¦ at a word's end is a reph too

    def test_ri_kar(self):
        self.assertEqual(d('L¦oúeNl'), 'কৃষ্ণনগর')                  # KRISHNA NAGAR

    def test_conjuncts_and_phalas(self):
        self.assertEqual(d('f›OQj'), 'পশ্চিম')                     # POSHCHIM
        self.assertEqual(d('j\xadd\x90›jL'), 'মাধ্যমিক')
        self.assertEqual(d('›hc\x90\xadmu'), 'বিদ্যালয়')
        self.assertEqual(d('fD\xadx'), 'প্রাঃ')
        self.assertEqual(d('\x81a¨¯'), 'স্বতন্ত্র')
        self.assertEqual(d('-p_VI\xadm'), 'সেন্ট্রাল')               # CENTRAL: I after a consonant is ra-phala
        self.assertEqual(d('pwmNA'), 'সংলগ্ন')                    # A after a consonant is na-phala

    def test_shared_bytes_by_context(self):
        self.assertEqual(d('Esl'), 'উত্তর')                        # s after the vowel u: ত্ত
        self.assertEqual(d('f\xads\xad'), 'পাড়া')                   # s elsewhere: ড়
        self.assertEqual(d('c›rZ'), 'দক্ষিণ')                      # r after i-kar: ক্ষ
        self.assertEqual(d('rl›Sx'), 'রেজিঃ')                      # r elsewhere: e-kar
        self.assertEqual(d('L›jE›e›V'), 'কমিউনিটি')                # E as a vowel
        self.assertEqual(d('N›h_cf\x0fl'), 'গোবিন্দপুর'.replace('গো', 'গ'))   # GOBIND PUR as written: গবিন্দপুর

    def test_chandrabindu_after_aa(self):
        self.assertEqual(d('Q\xadycf\x0fl'), 'চাঁদপুর')
        self.assertEqual(d('Qy\xadcf\x0fl'), 'চাঁদপুর')             # written before aa, stored after

    def test_digits(self):
        self.assertEqual(d('52ew p\xad-q-hl q\xadV'), '৫২নং সাহেবের হাট')


class Valid(unittest.TestCase):
    def test_good(self):
        s, u = decode('eNlh\xadsœ')
        self.assertTrue(valid(s, u))

    def test_unknown_byte(self):
        s, u = decode('ab\x07')
        self.assertFalse(valid(s, u))

    def test_broken_clusters(self):
        self.assertFalse(valid('ািকা'))
        self.assertFalse(valid('কা্'))
        self.assertFalse(valid('কাি'))
        self.assertFalse(valid('১২৩'))


if __name__ == '__main__':
    unittest.main()
