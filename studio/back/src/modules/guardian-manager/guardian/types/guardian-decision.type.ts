export type GuardianDecision = {
    diagnosis: string;
    confidence: number;
    action: 'reedit_clip' | 'wait' | 'notify_appeal' | 'accept' | 'ask_human';
    reeditInstructions: string | null;
    appealText: string | null;
    messageRu: string;
};
