/**
 * NEW — найдена, ждёт оценки агента; PROPOSED — подходит, ждёт «Подключить» (или авто);
 * SKIPPED — агент счёл неподходящей; JOINING — вступаем/качаем футаж; ACTIVE — кампания создана;
 * FAILED — не вышло (причина в error); REJECTED — человек отказался.
 */
export enum CampaignOfferStatusEnum {
    NEW = 'NEW',
    PROPOSED = 'PROPOSED',
    SKIPPED = 'SKIPPED',
    JOINING = 'JOINING',
    ACTIVE = 'ACTIVE',
    FAILED = 'FAILED',
    REJECTED = 'REJECTED',
}
