import { Module } from '@nestjs/common';
import { SourceModule } from './source/source.module';
import { ScoutModule } from './scout/scout.module';
import { CleanupModule } from './cleanup/cleanup.module';
import { ScoutTargetModule } from './scout-target/scout-target.module';

@Module({
    imports: [SourceModule, ScoutTargetModule, ScoutModule, CleanupModule],
})
export class SourceManagerModule {}
