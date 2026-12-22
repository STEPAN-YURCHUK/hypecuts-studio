export type ClaudeCliConfig = {
    bin: string;
    /** Рабочая папка агента — корень HYPECUTS_HOME: там CLAUDE.md и .claude/agents. */
    cwd: string;
    timeoutMs: number;
};
