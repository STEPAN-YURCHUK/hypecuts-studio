/**
 * Очередь `agent` — все вызовы `claude -p`. Строго один за раз (лимиты подписки),
 * поэтому один процессор `*` с concurrency 1: именованные @Process в Bull складывают concurrency.
 */
export const AGENT_QUEUE = 'agent';

export const AGENT_JOB = {
    PING: 'PING',
    PUBLISH_CLIP: 'PUBLISH_CLIP',
    CHECK_PUBLISHED: 'CHECK_PUBLISHED',
    EDITOR_DECIDE: 'EDITOR_DECIDE',
    EDITOR_CHECK: 'EDITOR_CHECK',
    EDITOR_REDO: 'EDITOR_REDO',
    SCOUT_DECIDE: 'SCOUT_DECIDE',
    IMPORT_POSTY_HISTORY: 'IMPORT_POSTY_HISTORY',
    ANALYST_RUN: 'ANALYST_RUN',
    USAGE_PROBE: 'USAGE_PROBE',
    GUARDIAN_DECIDE: 'GUARDIAN_DECIDE',
    CAMPAIGN_DECIDE: 'CAMPAIGN_DECIDE',
    CAMPAIGN_REDO: 'CAMPAIGN_REDO',
    POSTY_SYNC: 'POSTY_SYNC',
    CLIP_QUESTION: 'CLIP_QUESTION',
    POSTY_CANCEL: 'POSTY_CANCEL',
    CAMPAIGN_SCOUT: 'CAMPAIGN_SCOUT',
} as const;

/** Какому агенту принадлежит джоба — для карточек агентов на дашборде. */
export const AGENT_JOB_OWNER: Record<string, string> = {
    PING: 'PUBLISHER',
    USAGE_PROBE: 'SYSTEM',
    PUBLISH_CLIP: 'PUBLISHER',
    CHECK_PUBLISHED: 'PUBLISHER',
    IMPORT_POSTY_HISTORY: 'PUBLISHER',
    EDITOR_DECIDE: 'EDITOR',
    EDITOR_CHECK: 'EDITOR',
    EDITOR_REDO: 'EDITOR',
    SCOUT_DECIDE: 'SCOUT',
    ANALYST_RUN: 'ANALYST',
    GUARDIAN_DECIDE: 'GUARDIAN',
    CAMPAIGN_DECIDE: 'EDITOR',
    CAMPAIGN_REDO: 'EDITOR',
    POSTY_SYNC: 'PUBLISHER',
    CLIP_QUESTION: 'EDITOR',
    POSTY_CANCEL: 'PUBLISHER',
    CAMPAIGN_SCOUT: 'SCOUT',
};

export type AgentJobName = (typeof AGENT_JOB)[keyof typeof AGENT_JOB] | string;
