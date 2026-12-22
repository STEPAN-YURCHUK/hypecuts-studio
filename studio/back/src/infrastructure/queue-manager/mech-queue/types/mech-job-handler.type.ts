import { Job } from 'bull';

export type MechJobHandler<T = any> = (data: T, job: Job<T>) => Promise<any>;
