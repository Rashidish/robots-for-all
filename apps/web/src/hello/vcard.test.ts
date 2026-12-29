// Staff kit SK-1 (spec §2): the vCard behind "Save my contact".
import { describe, expect, it } from 'vitest';
import type { StaffPage } from '../../../../packages/settings/src/staff';
import { escapeText, fold, vcard, vcardHeaders } from './vcard';

const rashid: StaffPage = {
  slug: 'rashid',
  first_name: 'Rashid',
  surname: 'Ishmail',
  role: 'Founder',
  work_email: 'info@robotsforall.org.za',
  work_phone: null,
  status: 'active'
};

describe('vCard (SK-1)', () => {
  it('is a vCard 3.0 with the name, organisation, role, work email and page, CRLF lines', () => {
    expect(vcard(rashid)).toBe(
      [
        'BEGIN:VCARD',
        'VERSION:3.0',
        'FN:Rashid Ishmail',
        'N:Ishmail;Rashid;;;',
        'ORG:Robots For All',
        'TITLE:Founder',
        'EMAIL;TYPE=WORK:info@robotsforall.org.za',
        'URL:https://robotsforall.org.za/rashid',
        'END:VCARD',
        ''
      ].join('\r\n')
    );
  });

  it('adds TEL;TYPE=WORK only when a work phone is given', () => {
    expect(vcard(rashid)).not.toContain('TEL');
    const v = vcard({ ...rashid, work_phone: '+27821234567' });
    expect(v).toContain('\r\nTEL;TYPE=WORK:+27821234567\r\nEMAIL;TYPE=WORK:');
    expect(v.match(/TEL/g)).toHaveLength(1);
  });

  it('never carries a photo', () => {
    expect(vcard({ ...rashid, work_phone: '+27821234567' })).not.toMatch(/PHOTO|LOGO/);
  });

  it('escapes commas, semicolons, backslashes and new lines in text', () => {
    expect(escapeText('Head; Design, Build\\Test\nTwo')).toBe(
      'Head\\; Design\\, Build\\\\Test\\nTwo'
    );
    expect(vcard({ ...rashid, role: 'Head, Learning; Design' })).toContain(
      'TITLE:Head\\, Learning\\; Design'
    );
  });

  it('folds long lines at 75 octets without splitting a character', () => {
    const long = `TITLE:${'Ŝ'.repeat(60)}`;
    const folded = fold(long);
    for (const part of folded.split('\r\n')) {
      expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    }
    expect(folded.split('\r\n ').join('')).toBe(long);
    expect(fold('FN:Rashid Ishmail')).toBe('FN:Rashid Ishmail');
  });

  it('is sent as text/vcard, as a download, hidden from search engines', () => {
    expect(vcardHeaders('rashid')).toBe(
      '/rashid.vcf\n  Content-Type: text/vcard; charset=utf-8\n  Content-Disposition: attachment; filename="rashid.vcf"\n  X-Robots-Tag: noindex\n'
    );
  });
});
