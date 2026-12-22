/**
 * found → rendered → in_review → approved → scheduled → posted → measured.
 * REJECTED — модератор вернул с комментарием, Editor переделывает (revision++) и снова RENDERED.
 * DISCARDED — выброшен совсем, FAILED — рендер/проверка упали после всех попыток.
 */
export enum ClipStatusEnum {
    FOUND = 'FOUND',
    RENDERED = 'RENDERED',
    IN_REVIEW = 'IN_REVIEW',
    REJECTED = 'REJECTED',
    APPROVED = 'APPROVED',
    SCHEDULED = 'SCHEDULED',
    POSTED = 'POSTED',
    MEASURED = 'MEASURED',
    DISCARDED = 'DISCARDED',
    FAILED = 'FAILED',
}
