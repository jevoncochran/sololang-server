import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreatePracticeSessionDto } from './dto/create-practice-session.dto';
import { SubmitAnswerDto } from './dto/submit-answer.dto';
import { PracticeSessionsService } from './practice-sessions.service';

type AuthedRequest = { user: { userId: string } };

@Controller('practice-sessions')
@UseGuards(JwtAuthGuard)
export class PracticeSessionsController {
  constructor(private readonly practiceSessions: PracticeSessionsService) {}

  @Post()
  create(@Request() req: AuthedRequest, @Body() dto: CreatePracticeSessionDto) {
    return this.practiceSessions.create(req.user.userId, dto);
  }

  @Get(':id')
  get(@Request() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.practiceSessions.get(req.user.userId, id);
  }

  @Post(':id/answers')
  submitAnswer(
    @Request() req: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SubmitAnswerDto,
  ) {
    return this.practiceSessions.submitAnswer(req.user.userId, id, dto);
  }

  @Post(':id/finish')
  finish(
    @Request() req: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.practiceSessions.finish(req.user.userId, id);
  }
}
