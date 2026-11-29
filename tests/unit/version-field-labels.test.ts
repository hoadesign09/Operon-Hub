import { describe, expect, it } from 'vitest';
import {
  flattenSnapshotToRows,
  formatFriendlyFieldValue,
  formatSharePointVersionNo,
  getEntityTypeLabel,
  getFieldDisplayLabel,
  isTechnicalField,
  localizeChangeSummary,
} from '@/components/audit/version-field-labels';

describe('version-field-labels (SharePoint-style Version History formatting)', () => {
  it('maps entity types to clean VI/EN labels with fallback', () => {
    expect(getEntityTypeLabel('room_bookings', 'vi')).toBe('Lịch đặt phòng họp');
    expect(getEntityTypeLabel('room_bookings', 'en')).toBe('Meeting Room Booking');
    expect(getEntityTypeLabel('payment_requests', 'vi')).toBe('Phiếu đề nghị thanh toán');
    expect(getEntityTypeLabel('custom_widget', 'en')).toBe('Custom widget');
  });

  it('maps snake_case, camelCase, and nested array field paths to business column labels', () => {
    expect(getFieldDisplayLabel('start_time', 'vi')).toBe('Thời gian bắt đầu');
    expect(getFieldDisplayLabel('startTime', 'en')).toBe('Start Time');
    expect(getFieldDisplayLabel('items[0].unit_price', 'vi')).toBe('Danh sách hạng mục #1 › Đơn giá');
    expect(getFieldDisplayLabel('booked_by_employee_id', 'vi')).toBe('Nhân viên đặt lịch (ID)');
  });

  it('formats values into user-friendly VI/EN representations (empty, boolean, currency, date, enums, lists)', () => {
    expect(formatFriendlyFieldValue('notes', null, 'vi')).toEqual({
      text: '(Trống)',
      isEmpty: true,
    });
    expect(formatFriendlyFieldValue('notes', '', 'en')).toEqual({
      text: '(Empty)',
      isEmpty: true,
    });
    expect(formatFriendlyFieldValue('is_active', true, 'vi').text).toBe('Có');
    expect(formatFriendlyFieldValue('is_active', false, 'en').text).toBe('No');
    expect(formatFriendlyFieldValue('status', 'CONFIRMED', 'vi')).toEqual({
      text: 'Đã xác nhận',
      isEmpty: false,
      rawCode: 'CONFIRMED',
    });
    expect(formatFriendlyFieldValue('total_amount', 15000000, 'vi').text).toContain('15.000.000');
    expect(formatFriendlyFieldValue('start_date', '2026-11-28', 'vi').text).toBe('28/11/2026');
    expect(formatFriendlyFieldValue('amenities', ['Projector', 'TV'], 'vi').text).toBe(
      'Projector, TV',
    );
  });

  it('identifies technical system fields and formats SharePoint version numbers', () => {
    expect(isTechnicalField('updated_at')).toBe(true);
    expect(isTechnicalField('createdAt')).toBe(true);
    expect(isTechnicalField('status')).toBe(false);
    expect(formatSharePointVersionNo(1)).toBe('1.0');
    expect(formatSharePointVersionNo(4)).toBe('4.0');
  });

  it('flattens snapshots cleanly and localizes raw changeSummary strings', () => {
    const rows = flattenSnapshotToRows({
      title: 'Họp tuần',
      meta: { floor: 5, capacity: 12 },
      status: 'CONFIRMED',
    });
    expect(rows.map((r) => r.path)).toEqual(['title', 'meta.floor', 'meta.capacity', 'status']);

    const localized = localizeChangeSummary('updated: start_time, end_time, status', 3, 'vi');
    expect(localized).toBe('Thay đổi: Thời gian bắt đầu, Thời gian kết thúc, Trạng thái');
  });
});
