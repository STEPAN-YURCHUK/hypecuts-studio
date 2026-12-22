import { Injectable } from '@nestjs/common';
import { Transaction } from 'sequelize';
import { SourceRepository } from '../repositories/source.repository';
import { FindOrCreateLocalSourceData } from '../types/find-or-create-local-source-data.type';

@Injectable()
export class SourceService {
    constructor(private readonly sourceRepository: SourceRepository) {}

    /** Клип, заведённый руками из файла в исходники/, получает source с kind=FILE. */
    async findOrCreateLocal(data: FindOrCreateLocalSourceData, transaction?: Transaction) {
        return await this.sourceRepository.findOrCreateLocal(data, transaction);
    }
}
