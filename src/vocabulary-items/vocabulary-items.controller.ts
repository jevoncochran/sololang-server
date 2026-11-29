import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Request,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BulkCreateVocabularyItemsDto } from './dto/bulk-create-vocabulary-items.dto';
import { CreateVocabularyItemDto } from './dto/create-vocabulary-item.dto';
import { ImportFromPhotoDto } from './dto/import-from-photo.dto';
import { VocabularyCountsQueryDto } from './dto/vocabulary-counts-query.dto';
import { VocabularyItemsQueryDto } from './dto/vocabulary-items-query.dto';
import { MAX_PHOTO_BYTES, UploadedPhoto } from './photo-import';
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

  // The guard runs before the upload is parsed, so unauthenticated requests never get that far.
  // Multer keeps the file in memory (its default), and the photo is never written to disk.
  @UseGuards(JwtAuthGuard)
  @Post('import-from-photo')
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: MAX_PHOTO_BYTES, files: 1 } }))
  importFromPhoto(
    @Request() req: { user: { userId: string } },
    @Body() dto: ImportFromPhotoDto,
    @UploadedFile() image?: UploadedPhoto,
  ) {
    return this.vocabularyItemsService.importFromPhoto(req.user.userId, dto, image);
  }

  @UseGuards(JwtAuthGuard)
  @Post('bulk')
  createBulk(@Request() req: { user: { userId: string } }, @Body() dto: BulkCreateVocabularyItemsDto) {
    return this.vocabularyItemsService.createBulk(req.user.userId, dto);
  }
}
