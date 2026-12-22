import { Module } from '@nestjs/common';
import { ClaudeCliService } from './services/claude-cli.service';
import { PostyMcpService } from './services/posty-mcp.service';

@Module({
    providers: [ClaudeCliService, PostyMcpService],
    exports: [ClaudeCliService, PostyMcpService],
})
export class ClaudeCliModule {}
