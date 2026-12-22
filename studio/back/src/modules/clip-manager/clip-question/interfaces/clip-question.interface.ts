export interface IClipQuestionAttrs {
    clipId: number;
    question: string;
    answer?: string | null;
    status?: 'PENDING' | 'ANSWERED' | 'FAILED';
    channel?: 'dashboard' | 'telegram';
    agentRunId?: number | null;
    answeredAt?: Date | null;
}
