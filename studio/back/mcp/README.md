# Posty как отдельный MCP для Publisher

Зачем: через коннектор claude.ai Publisher тянет весь пользовательский контекст (~15K токенов на ход).
Свой сервер из `posty.mcp.json` грузится строго один — ~6.5K.

Разовая авторизация (OAuth в браузере, токен ляжет в Keychain):

    cd ~/Desktop/hypecuts
    claude --mcp-config studio/back/mcp/posty.mcp.json

В открывшейся сессии: `/mcp` → `posty` → Authenticate → войти в Posty (workspace HypeCuts) → `/exit`.
Потом в `studio/back/.development.env`: `POSTY_MCP_MODE=standalone` и `studio/bin/studio.sh restart back`.

Откат: `POSTY_MCP_MODE=connector`.
