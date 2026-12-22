import { Injectable } from '@nestjs/common';
import { SettingRepository } from '../repositories/setting.repository';
import { SETTING } from '../constants/setting.constants';

@Injectable()
export class SettingService {
    constructor(private readonly settingRepository: SettingRepository) {}

    async guardianMode(): Promise<'auto' | 'notify'> {
        return (await this.settingRepository.get(SETTING.GUARDIAN_MODE)) === 'notify' ? 'notify' : 'auto';
    }

    async setGuardianMode(mode: 'auto' | 'notify') {
        await this.settingRepository.set(SETTING.GUARDIAN_MODE, mode);
    }

    async campaignScoutMode(): Promise<'auto' | 'ask'> {
        return (await this.settingRepository.get(SETTING.CAMPAIGN_SCOUT_MODE)) === 'ask' ? 'ask' : 'auto';
    }

    async setCampaignScoutMode(mode: 'auto' | 'ask') {
        await this.settingRepository.set(SETTING.CAMPAIGN_SCOUT_MODE, mode);
    }

    /** Пауза плановых агентов (Scout, Analyst) — ставит Guardian при лимите подписки. */
    async agentsPaused(): Promise<{ until: string; reason: string } | null> {
        const value = await this.settingRepository.get(SETTING.AGENTS_PAUSED);
        if (!value?.until || new Date(value.until).getTime() < Date.now()) return null;
        return value;
    }

    async pauseAgents(until: Date, reason: string) {
        await this.settingRepository.set(SETTING.AGENTS_PAUSED, { until: until.toISOString(), reason });
    }

    async resumeAgents() {
        await this.settingRepository.remove(SETTING.AGENTS_PAUSED);
    }
}
