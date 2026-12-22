# HypeCuts Studio — эксплуатация

Дашборд: http://localhost:4101 · API: http://127.0.0.1:4100/api/v1

## Запуск и деплой
```
studio/bin/studio.sh status        # бэк, дашборд, awake (Mac не спит), Docker
studio/bin/studio.sh logs back     # логи (back | front)
studio/bin/studio.sh deploy        # после правок кода: миграции + сборка + перезапуск
studio/bin/studio.sh restart back  # незавершённые задачи вернутся в очередь сами
cd studio/back && npm test         # юнит-тесты (слоты, часовые пояса, окно Editor, ссылки, подписи)
```
Docker Desktop стартует при входе в систему, сервисы — через launchd (`studio/launchd/*.plist`).
Крышку ноутбука не закрывать — с закрытой крышкой macOS уснёт несмотря на `awake`.

## Входы (сессии в профиле Chrome `studio/.browser-profile`)
```
cd studio/back
npm run browser:login                 # Content Rewards (Google HypeCuts) — для автосабмита и заработка
npm run browser:login -- instagram    # Instagram @hypecuts.gg — для просмотров Reels
```
Posty для агентов — свой MCP (`back/mcp/README.md`, OAuth в Keychain).
Guardian каждое утро проверяет сессии и пишет в Telegram, если что-то разлогинило.

## Бэкапы
Каждую ночь в 03:30 (Киев): `studio/.data/backups/hypecuts-YYYY-MM-DD.sql.gz`, хранятся 14 последних.
Сделать сейчас: `curl -X POST localhost:4100/api/v1/backup`.

Восстановление (дамп с `--clean`, перезаписывает таблицы):
```
cd ~/Desktop/hypecuts/studio
studio/bin/studio.sh stop back
gunzip -c .data/backups/hypecuts-2026-11-12.sql.gz | docker compose exec -T postgres psql -q -U hypecuts -d hypecuts
studio/bin/studio.sh start back
```
Проверено 12.11: восстановление во временную базу, число строк во всех таблицах совпало.

## Расписание
| Когда (Киев) | Что |
|---|---|
| каждые 15 мин | Guardian: проверки (0 просмотров, Posty, сабмиты, зависания, очередь, запас, лимит) |
| каждые 3 ч | статистика: yt-dlp + Content Rewards + Instagram |
| каждые 6 ч | Analyst → идеи в Telegram |
| 03:30 | бэкап базы |
| 04:30 | чистка окон Scout и рабочих файлов Editor |
| 09:00 | утренняя сводка в Telegram; проверка сессий CR/Instagram |
| 09:30 | клипы кампаний: добрать по 3 на кампанию |
| 10:00, 18:00 | Scout |
