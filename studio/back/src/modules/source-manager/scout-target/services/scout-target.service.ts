import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { TwitchService } from 'src/infrastructure/twitch/services/twitch.service';
import { YoutubeService } from 'src/infrastructure/youtube/services/youtube.service';
import { ScoutTargetPlatformEnum } from '../enums/scout-target-platform.enum';
import { ScoutTargetRepository } from '../repositories/scout-target.repository';
import { ScoutTargetKindEnum } from '../enums/scout-target-kind.enum';
import { CreateScoutTargetDto, UpdateScoutTargetDto } from '../dtos/scout-target.dto';
import { ScoutTarget } from '../models/scout-target.model';

/** По умолчанию для игр: клипы от стольких просмотров (отсекаем шум). */
const GAME_MIN_VIEWS_DEFAULT = 300;

/**
 * Источники Scout: стримеры и игры. Проверяем через Twitch, что канал/категория существуют,
 * и подтягиваем аватар/обложку — чтобы на странице было видно, что именно добавлено.
 */
@Injectable()
export class ScoutTargetService {
    constructor(
        private readonly scoutTargetRepository: ScoutTargetRepository,
        private readonly twitchService: TwitchService,
        private readonly youtubeService: YoutubeService,
    ) {}

    async list() {
        const [targets, stats] = await Promise.all([this.scoutTargetRepository.findAll(), this.scoutTargetRepository.stats()]);
        return targets.map((t) => ({ ...t.toJSON(), stats: stats[t.id] || { clips: 0, inReview: 0, posted: 0, views: 0, lastClipAt: null } }));
    }

    async findActive() {
        return await this.scoutTargetRepository.findActive();
    }

    /** Такой же источник уже есть? (для автодобавления стримеров Scout'ом) */
    async findSame(key: Parameters<ScoutTargetRepository['findSame']>[0]) {
        return await this.scoutTargetRepository.findSame(key);
    }

    async findOne(id: number) {
        const target = await this.scoutTargetRepository.findOne(id);
        if (!target) throw new HttpException('scout_target_not_found', HttpStatus.NOT_FOUND);
        return target;
    }

    async create(dto: CreateScoutTargetDto) {
        // Ссылка на YouTube — сама подскажет площадку
        const youtube = dto.platform === ScoutTargetPlatformEnum.YOUTUBE || /youtube\.com|youtu\.be|^@/.test(dto.twitch.trim());
        if (dto.kind === ScoutTargetKindEnum.STREAMER && youtube) {
            const handle = this.youtubeService.handleFrom(dto.twitch);
            if (!handle) throw new HttpException('youtube_handle_invalid', HttpStatus.BAD_REQUEST);
            const channel = await this.youtubeService.channel(handle);
            if (!channel) throw new HttpException(`youtube_channel_not_found:${handle}`, HttpStatus.NOT_FOUND);
            await this.assertFree({ kind: ScoutTargetKindEnum.STREAMER, platform: ScoutTargetPlatformEnum.YOUTUBE, youtubeHandle: channel.handle, twitchLogin: null, twitchGame: null }, channel.name);
            return await this.scoutTargetRepository.create({
                kind: ScoutTargetKindEnum.STREAMER,
                platform: ScoutTargetPlatformEnum.YOUTUBE,
                youtubeHandle: channel.handle,
                title: channel.name,
                twitchLogin: null,
                twitchGame: null,
                gameFilter: dto.gameFilter || [],
                label: dto.label?.trim() || null,
                minViews: 0,
                languages: dto.languages || ['EN'],
                cam: null,
                delogo: null,
                imageUrl: channel.imageUrl,
                active: true,
                notes: dto.notes || null,
            });
        }

        if (dto.kind === ScoutTargetKindEnum.STREAMER) {
            const login = this.loginFrom(dto.twitch);
            const user = await this.twitchService.userInfo(login);
            if (!user) throw new HttpException(`twitch_user_not_found:${login}`, HttpStatus.NOT_FOUND);
            await this.assertFree({ kind: ScoutTargetKindEnum.STREAMER, platform: ScoutTargetPlatformEnum.TWITCH, twitchLogin: user.login, youtubeHandle: null, twitchGame: null }, user.displayName);
            const youtubeHandle = dto.youtube !== undefined ? await this.resolveYoutube(dto.youtube) : await this.guessYoutube(user.login, user.displayName);
            return await this.scoutTargetRepository.create({
                kind: ScoutTargetKindEnum.STREAMER,
                platform: ScoutTargetPlatformEnum.TWITCH,
                youtubeHandle,
                title: user.displayName,
                twitchLogin: user.login,
                twitchGame: null,
                gameFilter: dto.gameFilter || [],
                label: dto.label?.trim() || null,
                minViews: 0,
                languages: dto.languages || ['EN'],
                cam: null,
                delogo: null,
                imageUrl: user.imageUrl,
                active: true,
                notes: dto.notes || null,
            });
        }

        const game = await this.twitchService.gameInfo(dto.twitch.trim());
        if (!game) throw new HttpException(`twitch_game_not_found:${dto.twitch.trim()}`, HttpStatus.NOT_FOUND);
        await this.assertFree({ kind: ScoutTargetKindEnum.GAME, platform: ScoutTargetPlatformEnum.TWITCH, twitchGame: game.name, twitchLogin: null, youtubeHandle: null }, game.name);
        return await this.scoutTargetRepository.create({
            kind: ScoutTargetKindEnum.GAME,
            platform: ScoutTargetPlatformEnum.TWITCH,
            youtubeHandle: null,
            title: game.name,
            twitchLogin: null,
            twitchGame: game.name,
            gameFilter: [],
            label: dto.label?.trim() || this.shortLabel(game.name),
            minViews: dto.minViews ?? GAME_MIN_VIEWS_DEFAULT,
            languages: dto.languages || ['EN'],
            cam: null,
            delogo: null,
            imageUrl: game.imageUrl,
            active: true,
            notes: dto.notes || null,
        });
    }

    async update(id: number, dto: UpdateScoutTargetDto) {
        const target = await this.findOne(id);
        const { youtube, ...rest } = dto;
        const patch: Record<string, any> = { ...rest };
        // YouTube-канал вторым источником — только у Twitch-стримера (у YouTube-источника он основной)
        if (youtube !== undefined && target.kind === ScoutTargetKindEnum.STREAMER && target.platform === ScoutTargetPlatformEnum.TWITCH) {
            patch.youtubeHandle = await this.resolveYoutube(youtube);
        }
        await this.scoutTargetRepository.update(id, patch);
        return await this.findOne(id);
    }

    /** Ссылка/ник → проверенный @handle; пусто → null. */
    private async resolveYoutube(input: string | null): Promise<string | null> {
        if (!input?.trim()) return null;
        const handle = this.youtubeService.handleFrom(input);
        if (!handle) throw new HttpException('youtube_handle_invalid', HttpStatus.BAD_REQUEST);
        const channel = await this.youtubeService.channel(handle);
        if (!channel) throw new HttpException('youtube_channel_not_found', HttpStatus.NOT_FOUND);
        return channel.handle;
    }

    /**
     * Twitch-стример без указанного YouTube: пробуем @login и @DisplayName. Берём, только если имя канала
     * совпадает с ником (без регистра и знаков) — чтобы не подцепить чужой канал. Человек видит и может поправить.
     */
    async guessYoutube(login: string, displayName: string): Promise<string | null> {
        const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
        for (const handle of [...new Set([login, displayName.replace(/\s+/g, '')])]) {
            const channel = await this.youtubeService.channel(handle);
            if (channel && [norm(login), norm(displayName)].includes(norm(channel.name))) return channel.handle;
        }
        return null;
    }

    /** Клипы источника остаются (у них свой стример и история) — удаляем только сам источник. */
    async remove(id: number) {
        await this.findOne(id);
        await this.scoutTargetRepository.destroy(id);
        return { deleted: true };
    }

    async searchGames(query: string) {
        if (!query?.trim()) return [];
        return await this.twitchService.searchGames(query.trim());
    }

    /** Пилюля на клипе: «Grand Theft Auto VI» → «GTA VI», «Call of Duty: Warzone» → «WARZONE». */
    shortLabel(name: string) {
        if (name.includes(':')) return name.split(':').pop().trim().toUpperCase().slice(0, 16);
        if (name.length <= 12) return name.toUpperCase();
        const words = name.split(/\s+/);
        const tail = words.filter((w) => /^([IVX]+|\d+)$/.test(w));
        const initials = words.filter((w) => !tail.includes(w) && /^[A-Z]/.test(w) && w.length > 2).map((w) => w[0]);
        return [initials.join(''), ...tail].filter(Boolean).join(' ').toUpperCase() || name.toUpperCase().slice(0, 16);
    }

    private loginFrom(input: string) {
        const m = input.trim().match(/(?:twitch\.tv\/)?([A-Za-z0-9_]{3,25})\/?$/);
        if (!m) throw new HttpException('twitch_login_invalid', HttpStatus.BAD_REQUEST);
        return m[1].toLowerCase();
    }

    private async assertFree(key: Parameters<ScoutTargetRepository['findSame']>[0], title: string) {
        if (await this.scoutTargetRepository.findSame(key)) {
            throw new HttpException(`scout_target_exists:${title}`, HttpStatus.CONFLICT);
        }
    }

    /** Ссылка под ником на панели клипа. */
    static streamerUrl(target: Pick<ScoutTarget, 'platform' | 'twitchLogin' | 'youtubeHandle'>) {
        return target.platform === ScoutTargetPlatformEnum.YOUTUBE ? `youtube.com/@${target.youtubeHandle}` : `twitch.tv/${target.twitchLogin}`;
    }
}
