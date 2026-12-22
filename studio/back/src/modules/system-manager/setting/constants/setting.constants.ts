export const SETTING = {
    /** 'auto' — Guardian чинит сам; 'notify' — только сообщает. */
    GUARDIAN_MODE: 'guardian_mode',
    /** { until: ISO, reason } — Scout и Analyst не запускаются по крону до этого времени. */
    AGENTS_PAUSED: 'agents_paused',
    /** 'auto' — Scout сам подключает подходящие кампании CR; 'ask' — предлагает, подключаешь кнопкой. */
    CAMPAIGN_SCOUT_MODE: 'campaign_scout_mode',
} as const;
