/** PLANNED — слот назначен, в Posty ещё нет; SCHEDULED — запись в Posty создана; POSTED — вышел. */
export enum PostStatusEnum {
    PLANNED = 'PLANNED',
    UPLOADING = 'UPLOADING',
    SCHEDULED = 'SCHEDULED',
    POSTED = 'POSTED',
    FAILED = 'FAILED',
    CANCELLED = 'CANCELLED',
}
