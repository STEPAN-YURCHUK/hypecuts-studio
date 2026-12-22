import { pickSlots } from './pick-slots.util';

const SLOTS = ['10:05', '13:05', '16:35', '19:35', '22:05'];
const HOUR = 3600_000;
const base = { horizonDays: 14, slots: SLOTS, gapMs: HOUR, timeZone: 'Europe/Kiev' };
const iso = (dates: Date[]) => dates.map((d) => d.toISOString());

describe('pickSlots', () => {
    it('берёт ближайшие слоты после earliest, по порядку', () => {
        const slots = pickSlots({ ...base, earliest: new Date('2026-11-16T14:00:00Z'), taken: [], count: 3 });
        // 16.11 по Киеву: 16:35, 19:35, 22:05 = 14:35, 17:35, 20:05 UTC
        expect(iso(slots)).toEqual(['2026-11-16T14:35:00.000Z', '2026-11-16T17:35:00.000Z', '2026-11-16T20:05:00.000Z']);
    });

    it('переходит на следующий день, когда слоты дня кончились', () => {
        const slots = pickSlots({ ...base, earliest: new Date('2026-11-16T20:30:00Z'), taken: [], count: 1 });
        expect(iso(slots)).toEqual(['2026-11-17T08:05:00.000Z']);
    });

    it('не ставит пост ближе 60 мин к ручному посту (16:00 → 16:35 занят)', () => {
        const manual = new Date('2026-11-16T14:00:00Z').getTime(); // 16:00 Киев
        const slots = pickSlots({ ...base, earliest: new Date('2026-11-16T13:00:00Z'), taken: [manual], count: 1 });
        expect(iso(slots)).toEqual(['2026-11-16T17:35:00.000Z']);
    });

    it('слот ровно через 60 мин после поста — свободен', () => {
        const post = new Date('2026-11-16T13:35:00Z').getTime(); // 15:35 Киев
        const slots = pickSlots({ ...base, earliest: new Date('2026-11-16T13:00:00Z'), taken: [post], count: 1 });
        expect(iso(slots)).toEqual(['2026-11-16T14:35:00.000Z']);
    });

    it('занятый слот пропускается, а не дублируется', () => {
        const taken = [new Date('2026-11-16T14:35:00Z').getTime()];
        const slots = pickSlots({ ...base, earliest: new Date('2026-11-16T14:00:00Z'), taken, count: 2 });
        expect(iso(slots)).toEqual(['2026-11-16T17:35:00.000Z', '2026-11-16T20:05:00.000Z']);
    });

    it('слоты playbook с интервалом < 60 мин — второй из пары не берётся', () => {
        const slots = pickSlots({ ...base, slots: ['10:00', '10:30', '12:00'], earliest: new Date('2026-11-16T06:00:00Z'), taken: [], count: 2 });
        expect(iso(slots)).toEqual(['2026-11-16T08:00:00.000Z', '2026-11-16T10:00:00.000Z']);
    });

    it('горизонт исчерпан — отдаёт сколько нашлось', () => {
        const slots = pickSlots({ ...base, horizonDays: 0, earliest: new Date('2026-11-16T18:00:00Z'), taken: [], count: 5 });
        expect(slots).toHaveLength(1);
    });
});
