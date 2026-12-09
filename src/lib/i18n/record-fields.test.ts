import { describe, expect, it } from 'vitest';
import { RECORD_FIELD_LABELS, recordFieldLabel } from './record-fields';

describe('record field names', () => {
  // Review round 3: these showed as "Procurement nature", "Egp office id"… on Bangla pages.
  it('names the fields the reviewer saw in English, in Bangla', () => {
    for (const key of ['procurement_nature', 'funding_source', 'value_taka', 'value_kind', 'days_to_signing', 'egp_office_id', 'n_lots', 'advance_procurement_app', 'completion_label']) {
      expect(recordFieldLabel(key, 'bn'), key).toMatch(/[ঀ-৿]/);
      expect(recordFieldLabel(key, 'en'), key).toMatch(/^[A-Z]/);
    }
  });
  it('has a Bangla name with Bangla words and an English name for every key', () => {
    for (const [key, l] of Object.entries(RECORD_FIELD_LABELS)) {
      expect(l.bn, key).toMatch(/[ঀ-৿]/);
      expect(l.en.trim(), key).not.toBe('');
    }
  });
  it('has none for a key it does not know, nor for inherited names', () => {
    expect(recordFieldLabel('something_new', 'bn')).toBeNull();
    expect(recordFieldLabel('constructor', 'bn')).toBeNull();
  });
});
