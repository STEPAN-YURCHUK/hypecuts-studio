import { addDays, zonedDate, zonedToUtc } from './zoned-time.util';

describe('zoned-time.util (Europe/Kiev)', () => {
    const TZ = 'Europe/Kiev';

    it('зимой Киев = UTC+2', () => {
        expect(zonedToUtc('2026-11-16', '10:05', TZ).toISOString()).toBe('2026-11-16T08:05:00.000Z');
    });

    it('летом Киев = UTC+3', () => {
        expect(zonedToUtc('2027-07-01', '10:05', TZ).toISOString()).toBe('2027-07-01T07:05:00.000Z');
    });

    it('переход на летнее время (29.03.2026, 03:00 → 04:00) не съедает слоты дня', () => {
        expect(zonedToUtc('2026-03-29', '10:05', TZ).toISOString()).toBe('2026-03-29T07:05:00.000Z');
        expect(zonedToUtc('2026-03-28', '22:05', TZ).toISOString()).toBe('2026-03-28T20:05:00.000Z');
    });

    it('дата по Киеву после 22:00 UTC — уже следующий день', () => {
        expect(zonedDate(new Date('2026-11-16T22:30:00Z'), TZ)).toBe('2026-11-17');
        expect(zonedDate(new Date('2026-11-16T21:30:00Z'), TZ)).toBe('2026-11-16');
    });

    it('addDays переходит через месяц и год', () => {
        expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
        expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    });
});
