import { clampToWindow } from './clamp-window.util';

const win = (windowStart: number, windowLength: number, isCampaign = false) => ({ windowStart, windowLength, isCampaign });

describe('clampToWindow', () => {
    it('нормальный ответ агента проходит как есть', () => {
        expect(clampToWindow(win(0, 80), { startSec: 34, lengthSec: 24, hook1: 'A', hook2: 'B', killTimes: [4, 16] })).toEqual({
            startSec: 34, lengthSec: 24, hook1: 'A', hook2: 'B', killTimes: [4, 16],
        });
    });

    it('клип стримера короче 12 с растягивается до 12', () => {
        expect(clampToWindow(win(0, 80), { startSec: 10, lengthSec: 8 }).lengthSec).toBe(12);
    });

    it('кампания может быть от 7 с', () => {
        expect(clampToWindow(win(0, 80, true), { startSec: 10, lengthSec: 8 }).lengthSec).toBe(8);
    });

    it('длиннее 60 с режется до 60', () => {
        expect(clampToWindow(win(0, 200), { startSec: 0, lengthSec: 90 }).lengthSec).toBe(60);
    });

    it('старт за концом окна сдвигается так, чтобы клип влез', () => {
        expect(clampToWindow(win(100, 150), { startSec: 240, lengthSec: 30 })).toMatchObject({ startSec: 220, lengthSec: 30 });
    });

    it('старт до начала окна поднимается к началу', () => {
        expect(clampToWindow(win(100, 150), { startSec: 20, lengthSec: 30 })).toMatchObject({ startSec: 100 });
    });

    it('окно короче минимума — клип = всё окно, киллы за его концом выкидываются', () => {
        const r = clampToWindow(win(0, 10), { startSec: 0, lengthSec: 20, killTimes: [3, 9, 12] });
        expect(r).toMatchObject({ startSec: 0, lengthSec: 10, killTimes: [3, 9] });
    });

    it('мусор вместо чисел и длинные хуки не ломают', () => {
        const r = clampToWindow(win(0, 80), { startSec: NaN, lengthSec: undefined, hook1: 'X'.repeat(80), killTimes: [-1, 5.55] });
        expect(r.startSec).toBe(0);
        expect(r.lengthSec).toBe(25);
        expect(r.hook1).toHaveLength(40);
        expect(r.killTimes).toEqual([5.6]);
    });
});
