import { Body, Controller, Get, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BulkCreateVocabularyItemsDto } from './dto/bulk-create-vocabulary-items.dto';
import { CreateVocabularyItemDto } from './dto/create-vocabulary-item.dto';
import { VocabularyCountsQueryDto } from './dto/vocabulary-counts-query.dto';
import { VocabularyItemsQueryDto } from './dto/vocabulary-items-query.dto';
import { VocabularyItemsService } from './vocabulary-items.service';

@Controller('vocabulary-items')
export class VocabularyItemsController {
  constructor(private readonly vocabularyItemsService: VocabularyItemsService) {}

  @UseGuards(JwtAuthGuard)
  @Get('counts')
  getCounts(@Request() req: { user: { userId: string } }, @Query() query: VocabularyCountsQueryDto) {
    return this.vocabularyItemsService.getCounts(req.user.userId, query.languageEnrollmentId);
  }

  @UseGuards(JwtAuthGuard)
  @Get()
  findAll(@Request() req: { user: { userId: string } }, @Query() query: VocabularyItemsQueryDto) {
    return this.vocabularyItemsService.findAll(req.user.userId, query);
  }

  @UseGuards(JwtAuthGuard)
  @Post()
  create(@Request() req: { user: { userId: string } }, @Body() dto: CreateVocabularyItemDto) {
    return this.vocabularyItemsService.create(req.user.userId, dto);
  }

  @UseGuards(JwtAuthGuard)
  @Post('bulk')
  createBulk(@Request() req: { user: { userId: string } }, @Body() dto: BulkCreateVocabularyItemsDto) {
    return this.vocabularyItemsService.createBulk(req.user.userId, dto);
  }
}
