import { ProposalStatusEnum } from '../enums/proposal-status.enum';

export interface IProposalAttrs {
    agentRunId?: number | null;
    title: string;
    text: string;
    evidence?: Record<string, any>;
    playbookPatch?: Record<string, any> | null;
    status?: ProposalStatusEnum;
    decisionComment?: string | null;
    decidedAt?: Date | null;
}
