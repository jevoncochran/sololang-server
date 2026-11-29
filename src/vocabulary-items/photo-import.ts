import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

// Keep in step with the limits in sololang-ai (MAX_IMAGE_BYTES and the formats it accepts).
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const ALLOWED_PHOTO_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

// Only the parts of Multer's file object that we use, so we don't need Multer's types.
export interface UploadedPhoto {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

export const PHOTO_IMPORT_LIMIT = 10;
export const PHOTO_IMPORT_WINDOW_MS = 10 * 60 * 1000;

/**
 * Caps how many photos one user can send to the AI service in a window, because every photo is
 * a paid model call. It lives in memory, so it resets when the server restarts and does not
 * span several server instances. Fine for one server; replace it with a shared store (for
 * example Redis) before running more than one.
 */
@Injectable()
export class PhotoImportRateLimiter {
  private readonly requests = new Map<string, number[]>();

  consume(userId: string, now: number = Date.now()): void {
    const recent = (this.requests.get(userId) ?? []).filter(
      (timestamp) => now - timestamp < PHOTO_IMPORT_WINDOW_MS,
    );

    if (recent.length >= PHOTO_IMPORT_LIMIT) {
      this.requests.set(userId, recent);
      const minutes = Math.ceil(
        (recent[0] + PHOTO_IMPORT_WINDOW_MS - now) / 60_000,
      );
      throw new HttpException(
        `You have imported a lot of photos recently. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    recent.push(now);
    this.requests.set(userId, recent);
  }
}
