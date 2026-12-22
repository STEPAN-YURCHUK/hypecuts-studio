/**
 * OPEN — найдено; WAITING — решили подождать (перепроверим); FIXED — Guardian починил сам;
 * ESCALATED — написал человеку (не уверен / чинить нечем); RESOLVED — проблема ушла сама или закрыта человеком.
 */
export enum IncidentStatusEnum {
    OPEN = 'OPEN',
    WAITING = 'WAITING',
    FIXED = 'FIXED',
    ESCALATED = 'ESCALATED',
    RESOLVED = 'RESOLVED',
}
