# HypeCuts Studio

Дашборд и бэкенд для монтажа и публикации игровых клипов: NestJS (`studio/back`), Next.js (`studio/front`), Postgres, Redis, рендер на Python и ffmpeg (`_work`).

Это очищенная версия рабочего проекта. В неё не входят инструкции агентов (`.claude/agents`) и `CLAUDE.md`, на которые ссылается код; без них агенты не запустятся.

Перед запуском:
- скопировать `studio/back/.example.env` в `studio/back/.development.env` и заполнить;
- заменить `/Users/you` в `studio/launchd/*.plist` на свой путь;
- указать id своих каналов Posty в `studio/back/src/modules/publishing-manager/post/constants/publishing.constants.ts`.

Эксплуатация: [studio/README.md](studio/README.md).
