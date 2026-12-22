export type EnqueueMechJobOptions = {
    /** Ключ дедупликации: джоба с тем же jobId, пока жива в Redis, второй раз не встанет. */
    jobId?: string;
    delayMs?: number;
    attempts?: number;
    /** Фиксированная пауза между попытками вместо экспоненты по умолчанию. */
    backoffMs?: number;
    /** Меньше — раньше. Сабмит в Content Rewards (окно 30 мин) важнее рендера. */
    priority?: number;
};
