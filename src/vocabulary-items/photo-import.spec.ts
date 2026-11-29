import { HttpException } from '@nestjs/common';
import {
  PHOTO_IMPORT_LIMIT,
  PHOTO_IMPORT_WINDOW_MS,
  PhotoImportRateLimiter,
} from './photo-import';

function statusOf(fn: () => void): number | undefined {
  try {
    fn();
  } catch (error) {
    return error instanceof HttpException ? error.getStatus() : undefined;
  }
  return undefined;
}

describe('PhotoImportRateLimiter', () => {
  const start = 1_000_000;

  it('allows up to the limit and then answers 429', () => {
    const limiter = new PhotoImportRateLimiter();
    for (let i = 0; i < PHOTO_IMPORT_LIMIT; i++) {
      expect(
        statusOf(() => limiter.consume('user-1', start + i)),
      ).toBeUndefined();
    }
    expect(statusOf(() => limiter.consume('user-1', start + 100))).toBe(429);
  });

  it('counts each user separately', () => {
    const limiter = new PhotoImportRateLimiter();
    for (let i = 0; i < PHOTO_IMPORT_LIMIT; i++)
      limiter.consume('user-1', start);
    expect(statusOf(() => limiter.consume('user-2', start))).toBeUndefined();
  });

  it('allows photos again once the window has passed', () => {
    const limiter = new PhotoImportRateLimiter();
    for (let i = 0; i < PHOTO_IMPORT_LIMIT; i++)
      limiter.consume('user-1', start);
    const later = start + PHOTO_IMPORT_WINDOW_MS;
    expect(statusOf(() => limiter.consume('user-1', later))).toBeUndefined();
  });

  it('says how long to wait, rounded up to whole minutes', () => {
    const limiter = new PhotoImportRateLimiter();
    for (let i = 0; i < PHOTO_IMPORT_LIMIT; i++)
      limiter.consume('user-1', start);
    const oneMinuteAndABitIn = start + 61_000;
    expect(() => limiter.consume('user-1', oneMinuteAndABitIn)).toThrow(
      /10 minutes|9 minutes/,
    );
    expect(() =>
      limiter.consume('user-1', start + PHOTO_IMPORT_WINDOW_MS - 1_000),
    ).toThrow(/1 minute\./);
  });
});
