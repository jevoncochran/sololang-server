import { Module } from '@nestjs/common';
import { PracticeSessionsController } from './practice-sessions.controller';
import { PracticeSessionsService } from './practice-sessions.service';

@Module({
  controllers: [PracticeSessionsController],
  providers: [PracticeSessionsService],
})
export class PracticeModule {}
