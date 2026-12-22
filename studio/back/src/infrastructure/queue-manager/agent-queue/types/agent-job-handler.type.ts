import { Job } from 'bull';

export type AgentJobHandler<T = any> = (data: T, job: Job<T>) => Promise<any>;
