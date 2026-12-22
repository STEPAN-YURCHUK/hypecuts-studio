#!/bin/zsh
# HypeCuts Studio — управление сервисами launchd.
#
#   studio.sh install          поставить автозапуск (бэк + дашборд) и запустить
#   studio.sh uninstall        убрать автозапуск и остановить
#   studio.sh status           что запущено, отвечают ли API и дашборд
#   studio.sh restart [svc]    перезапуск (back | front | без аргумента — оба)
#   studio.sh stop [svc]       остановить до следующего входа в систему / start
#   studio.sh start [svc]      запустить
#   studio.sh logs [svc]       хвост логов (по умолчанию back)
#   studio.sh deploy           миграции + сборка бэка и фронта + перезапуск
set -euo pipefail

STUDIO="${0:A:h:h}"
AGENTS="$HOME/Library/LaunchAgents"
LOGS="$STUDIO/.data/logs"
DOMAIN="gui/$(id -u)"
SERVICES=(back front awake)

label() { echo "gg.hypecuts.studio-$1"; }
services() { if [[ -n "${1:-}" ]]; then echo "$1"; else echo "${SERVICES[@]}"; fi; }

loaded() { launchctl print "$DOMAIN/$(label $1)" >/dev/null 2>&1; }

start() {
    for s in $(services "${1:-}"); do
        if loaded $s; then launchctl kickstart "$DOMAIN/$(label $s)"
        else launchctl bootstrap "$DOMAIN" "$AGENTS/$(label $s).plist"; fi
        echo "▶ $s"
    done
}

stop() {
    for s in $(services "${1:-}"); do
        loaded $s && launchctl bootout "$DOMAIN/$(label $s)" && echo "■ $s" || echo "· $s не запущен"
    done
}

restart() {
    for s in $(services "${1:-}"); do
        if loaded $s; then launchctl kickstart -k "$DOMAIN/$(label $s)" && echo "↻ $s"
        else start $s; fi
    done
}

case "${1:-status}" in
    install)
        mkdir -p "$AGENTS" "$LOGS"
        # Ручные запуски (из терминала/Claude) держат порты 4100/4101 — гасим
        pkill -TERM -f "^node dist/main" 2>/dev/null || true
        pkill -TERM -f "next dev -p 4101" 2>/dev/null || true
        sleep 2
        for s in $SERVICES; do
            cp "$STUDIO/launchd/$(label $s).plist" "$AGENTS/"
            loaded $s && launchctl bootout "$DOMAIN/$(label $s)" || true
            launchctl bootstrap "$DOMAIN" "$AGENTS/$(label $s).plist"
            echo "✓ $s: автозапуск включён"
        done
        ;;
    uninstall)
        stop
        for s in $SERVICES; do rm -f "$AGENTS/$(label $s).plist"; done
        echo "✓ автозапуск убран"
        ;;
    start) start "${2:-}" ;;
    stop) stop "${2:-}" ;;
    restart) restart "${2:-}" ;;
    logs) tail -n 80 -f "$LOGS/${2:-back}.log" ;;
    deploy)
        (cd "$STUDIO/back" && npm run -s migrate && npm run -s build)
        (cd "$STUDIO/front" && npm run -s build)
        restart
        ;;
    status)
        for s in $SERVICES; do
            if loaded $s; then
                pid=$(launchctl print "$DOMAIN/$(label $s)" | awk '/\tpid =/{print $3}')
                code=$(launchctl print "$DOMAIN/$(label $s)" | awk '/last exit code/{print $5}')
                echo "$s: launchd ✓  pid ${pid:-—}  last exit ${code:-—}"
            else
                echo "$s: launchd ✗ (не установлен — studio.sh install)"
            fi
        done
        echo "api:  $(curl -s -o /dev/null -w '%{http_code}' --max-time 3 http://127.0.0.1:4100/api/v1/queues || echo down)"
        echo "dash: $(curl -s -o /dev/null -w '%{http_code}' --max-time 3 http://127.0.0.1:4101/ || echo down)"
        echo "docker: $(docker compose -f "$STUDIO/docker-compose.yml" ps --format '{{.Service}}={{.State}}' 2>/dev/null | tr '\n' ' ' || echo down)"
        ;;
    *) sed -n '2,12p' "$0"; exit 1 ;;
esac
