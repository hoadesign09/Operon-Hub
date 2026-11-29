import { describe, expect, it } from 'vitest';
import {
  filterPeopleOptions,
  formatPeopleNameList,
  getPersonInitials,
  normalizePersonSearchText,
  parsePeopleNameList,
  splitHighlightSegments,
  tokenizePersonQuery,
} from '@/lib/portable/people-picker-utils';

describe('people-picker-utils (portable)', () => {
  it('normalizes Vietnamese diacritics including đ/Đ and extra whitespace', () => {
    expect(normalizePersonSearchText('  Nguyễn Minh Đức  ')).toBe('nguyen minh duc');
    expect(normalizePersonSearchText('Đặng Thị Ánh Tuyết')).toBe('dang thi anh tuyet');
    expect(tokenizePersonQuery('  Trần   Thị   Lan  ')).toEqual(['tran', 'thi', 'lan']);
  });

  it('filters and ranks people using multi-token accent-insensitive search', () => {
    const people = [
      { fullName: 'Trần Minh Quang', code: 'NV003', email: 'quang@operon.vn', department: 'Kinh doanh' },
      { fullName: 'Nguyễn Minh Đức', code: 'NV001', email: 'duc.nm@operon.vn', department: 'Công nghệ thông tin' },
      { fullName: 'Đỗ Thu Hà', code: 'NV002', email: 'ha.dt@operon.vn', department: 'Hành chính Nhân sự' },
    ];

    const byNameNoAccent = filterPeopleOptions(people, 'duc');
    expect(byNameNoAccent).toHaveLength(1);
    expect(byNameNoAccent[0]?.code).toBe('NV001');

    const byMultiToken = filterPeopleOptions(people, 'nguyen cong nghe');
    expect(byMultiToken).toHaveLength(1);
    expect(byMultiToken[0]?.fullName).toBe('Nguyễn Minh Đức');

    const byPrefixRank = filterPeopleOptions(people, 'do');
    expect(byPrefixRank[0]?.code).toBe('NV002');
  });

  it('extracts 1–2 letter initials cleanly including names with parenthetical role tags', () => {
    expect(getPersonInitials('Nguyễn Văn Minh')).toBe('NM');
    expect(getPersonInitials('Đặng Thị Mai Phương (C&B)')).toBe('ĐP');
    expect(getPersonInitials('Hoàng Đức Thắng (PMO)')).toBe('HT');
    expect(getPersonInitials('Admin')).toBe('AD');
    expect(getPersonInitials('')).toBe('?');
  });

  it('parses and formats comma-separated passenger/attendee name lists with dedupe & maxLength', () => {
    const parsed = parsePeopleNameList('Nguyễn Văn A, Trần Thị B; nguyen van a,  Khách đối tác C ');
    expect(parsed).toEqual(['Nguyễn Văn A', 'Trần Thị B', 'Khách đối tác C']);

    const formatted = formatPeopleNameList(['Nguyễn Văn A', 'Trần Thị B', 'NGUYỄN VĂN A'], 500);
    expect(formatted).toBe('Nguyễn Văn A, Trần Thị B');

    const truncated = formatPeopleNameList(['Người Một', 'Người Hai', 'Người Ba'], 22);
    expect(truncated.length).toBeLessThanOrEqual(22);
    expect(truncated.endsWith(',')).toBe(false);
  });

  it('highlights matched Vietnamese text segments without breaking diacritics', () => {
    const segments = splitHighlightSegments('Nguyễn Minh Đức', 'duc');
    expect(segments.some((s) => s.match && s.text === 'Đức')).toBe(true);
    expect(segments.map((s) => s.text).join('')).toBe('Nguyễn Minh Đức');
  });
});
