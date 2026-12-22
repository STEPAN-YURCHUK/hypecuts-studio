import { addDays, zonedDate, zonedToUtc } from '../../post/utils/zoned-time.util';

export type PickSlotsParams = {
    /** Раньше этого момента слоты не берём (now + lead, PUBLISH_NOT_BEFORE). */
    earliest: Date;
    horizonDays: number;
    /** Слоты дня, "HH:MM" в timeZone. */
    slots: string[];
    /** Время уже занятых постов (мс) — свои и ручные. */
    taken: number[];
    /** Минимум между двумя постами. */
    gapMs: number;
    count: number;
    timeZone: string;
};

/**
 * Ближайшие `count` свободных слотов. Чистая функция — планировщик даёт ей данные из базы,
 * тесты — свои. Слот занят, если ближе `gapMs` уже есть пост (или слот, выбранный этим же вызовом).
 */
export const pickSlots = (p: PickSlotsParams): Date[] => {
    const firstDay = zonedDate(p.earliest, p.timeZone);
    const result: Date[] = [];
    for (let day = 0; day <= p.horizonDays && result.length < p.count; day++) {
        const date = addDays(firstDay, day);
        for (const time of p.slots) {
            const slot = zonedToUtc(date, time, p.timeZone);
            if (slot < p.earliest) continue;
            if ([...p.taken, ...result.map((r) => r.getTime())].some((t) => Math.abs(t - slot.getTime()) < p.gapMs)) continue;
            result.push(slot);
            if (result.length === p.count) break;
        }
    }
    return result;
};
