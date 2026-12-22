/**
 * Локальное время в часовом поясе → UTC Date. Без библиотек: смещение пояса берём из Intl
 * для этого момента (учитывает переход на летнее время).
 */
export const zonedToUtc = (date: string, time: string, timeZone: string): Date => {
    const [y, m, d] = date.split('-').map(Number);
    const [hh, mm] = time.split(':').map(Number);
    const guess = Date.UTC(y, m - 1, d, hh, mm);
    const offset = tzOffsetMs(new Date(guess), timeZone);
    const result = guess - offset;
    // Во время перевода часов первое приближение может промахнуться на час — уточняем
    const fix = tzOffsetMs(new Date(result), timeZone);
    return new Date(guess - fix);
};

/** YYYY-MM-DD в часовом поясе для момента `at`. */
export const zonedDate = (at: Date, timeZone: string): string =>
    new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);

export const addDays = (date: string, days: number): string => {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

export const formatZoned = (at: Date, timeZone: string): string =>
    new Intl.DateTimeFormat('ru-RU', { timeZone, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(at);

const tzOffsetMs = (at: Date, timeZone: string): number => {
    const parts = Object.fromEntries(
        new Intl.DateTimeFormat('en-US', {
            timeZone,
            hourCycle: 'h23',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
        })
            .formatToParts(at)
            .map((p) => [p.type, p.value]),
    );
    const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
    return asUtc - Math.floor(at.getTime() / 1000) * 1000;
};
