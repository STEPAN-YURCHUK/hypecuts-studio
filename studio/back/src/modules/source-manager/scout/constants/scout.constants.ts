/** Игра: сколько топ-клипов категории показываем агенту за раз (самые просматриваемые). */
export const SCOUT_GAME_CLIPS_PER_TARGET = 12;

/** «Нужны СВЕЖИЕ стримы» (CLAUDE.md): VOD не старше N дней. */
export const SCOUT_MAX_AGE_DAYS = 3;

/** Запас (решение владельца: 10) = 2 дня по 5 клипов: всё, что выйдет в ближайшие SCOUT_STOCK_HORIZON_H часов, + в работе. */
export const SCOUT_STOCK_TARGET = 10;
export const SCOUT_STOCK_HORIZON_H = 48;

/** Сколько последних эфиров стримера смотреть за один поиск (при большом периоде). */
export const SCOUT_MAX_VODS_PER_TARGET = 6;

/** Чат длинного эфира сканируем только за последние N часов (марафоны по 40+ ч). */
export const SCOUT_CHAT_SCAN_HOURS = 10;
/** Идущий эфир: последние минуты VOD ещё не доступны/чат не догнал — не трогаем. */
export const SCOUT_LIVE_TAIL_SEC = 15 * 60;

/** Ручной запуск без «сколько» — ищем хотя бы столько, даже если запаса хватает. */
export const SCOUT_MANUAL_MIN = 3;

/** Больше за раз не берём: лимиты подписки и диск (~150 МБ на окно). */
export const SCOUT_MAX_PER_RUN = 5;

/** Ручной запуск с явным «сколько кандидатов» — до 15 (решение владельца 12.11). */
export const SCOUT_MANUAL_MAX_PER_RUN = 15;

/** Пики чата: минута активнее медианы VOD во столько раз и не меньше стольких сообщений. */
export const CHAT_PEAK_RATIO = 2.2;
export const CHAT_PEAK_MIN_MESSAGES = 8;
/** У YouTube-эфиров чат обычно тише — порог ниже. */
export const CHAT_PEAK_MIN_MESSAGES_YOUTUBE = 4;
export const CHAT_PEAKS_PER_VOD = 6;

/** Чат реагирует с опозданием ~20–40 с: окно начинаем раньше пика. */
export const CHAT_WINDOW_LEAD_SEC = 100;
export const CHAT_WINDOW_LENGTH_SEC = 150;


/** Куда кладём окна, относительно HYPECUTS_HOME. */
export const SCOUT_DOWNLOAD_DIR = 'исходники';

/** Два сигнала в одном VOD ближе этого (с) — один и тот же момент. */
export const SCOUT_SAME_MOMENT_SEC = 60;

/** Сколько наших клипов показывать Scout'у для проверки на повтор. */
export const SCOUT_OUR_CLIPS_IN_PROMPT = 60;

/** Выбор моментов обычно < 1 мин; дольше — CLI завис, рубим и повторяем. */
export const SCOUT_DECIDE_TIMEOUT_MS = 6 * 60_000;
