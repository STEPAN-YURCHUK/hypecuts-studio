/** Половинки эмодзи (одиночные суррогаты) и \u0000 — Postgres jsonb их не принимает: «invalid input syntax for type json». */
const BAD_CHARS = /\u0000|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

/** Глубокая копия, где во всех строках выкинуты символы, которые не примет jsonb (текст чата, комментарии). */
export const jsonSafe = <T>(value: T): T => {
    if (typeof value === 'string') return value.replace(BAD_CHARS, '') as T;
    if (Array.isArray(value)) return value.map(jsonSafe) as T;
    if (value && typeof value === 'object' && !(value instanceof Date)) {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, jsonSafe(v)])) as T;
    }
    return value;
};
