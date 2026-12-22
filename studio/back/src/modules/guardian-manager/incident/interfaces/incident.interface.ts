import { IncidentKindEnum } from '../enums/incident-kind.enum';
import { IncidentStatusEnum } from '../enums/incident-status.enum';

export interface IIncidentAttrs {
    kind: IncidentKindEnum;
    dedupeKey: string;
    entityType?: string | null;
    entityId?: number | null;
    status?: IncidentStatusEnum;
    severity?: 'info' | 'warning' | 'critical';
    summary: string;
    details?: Record<string, any>;
    diagnosis?: string | null;
    confidence?: number | null;
    action?: string | null;
    actionResult?: Record<string, any> | null;
    agentRunId?: number | null;
    resolvedAt?: Date | null;
}
