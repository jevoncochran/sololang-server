import { Body, Controller, Get, Post, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateLanguageEnrollmentDto } from './dto/create-language-enrollment.dto';
import { LanguageEnrollmentsService } from './language-enrollments.service';

@Controller('language-enrollments')
export class LanguageEnrollmentsController {
  constructor(private readonly languageEnrollmentsService: LanguageEnrollmentsService) {}

  @UseGuards(JwtAuthGuard)
  @Get()
  findAllForUser(@Request() req: { user: { userId: string } }) {
    return this.languageEnrollmentsService.findAllForUser(req.user.userId);
  }

  @UseGuards(JwtAuthGuard)
  @Post()
  create(
    @Request() req: { user: { userId: string } },
    @Body() dto: CreateLanguageEnrollmentDto,
  ) {
    return this.languageEnrollmentsService.create(req.user.userId, dto);
  }
}
