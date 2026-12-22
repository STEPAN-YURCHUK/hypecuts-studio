/**
 * Переменные окружения, которые нельзя отдавать дочернему `claude`:
 * - ключи API — с ними CLI ушёл бы на платный API вместо подписки;
 * - CLAUDECODE / CLAUDE_CODE_* — метки родительской сессии (если бэк запущен из Claude Code),
 *   с ними дочерний процесс считает себя вложенной сессией.
 */
export const CLAUDE_ENV_BLOCKLIST = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDECODE', 'CLAUDE_PID', 'CLAUDE_EFFORT'];
export const CLAUDE_ENV_BLOCKED_PREFIXES = ['CLAUDE_CODE_'];

/** Через сколько после SIGTERM добивать процесс SIGKILL. */
export const CLAUDE_KILL_GRACE_MS = 5_000;

/**
 * Метка в `--name` каждого запуска. При kill -9 бэка дочерний claude остаётся жить сиротой
 * (и, например, может довести публикацию) — на старте добиваем всё с этой меткой.
 * Бэк один, очередь последовательная, так что чужих процессов с меткой быть не может.
 */
export const CLAUDE_PROCESS_MARKER = 'hypecuts-agent';
