import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';

function controllerWith(queryRaw: jest.Mock) {
  const prisma = { $queryRaw: queryRaw } as unknown as PrismaService;
  return new HealthController(prisma);
}

async function failureOf(controller: HealthController) {
  return (await controller
    .check()
    .catch((caught: unknown) => caught)) as ServiceUnavailableException;
}

describe('HealthController', () => {
  let logged: jest.SpyInstance;

  beforeEach(() => {
    logged = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(() => {
    logged.mockRestore();
  });

  it('reports ok when the database answers', async () => {
    const queryRaw = jest.fn().mockResolvedValue([{ '?column?': 1 }]);

    await expect(controllerWith(queryRaw).check()).resolves.toEqual({
      status: 'ok',
    });
    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(logged).not.toHaveBeenCalled();
  });

  it('answers 503 when the database cannot be reached', async () => {
    const queryRaw = jest
      .fn()
      .mockRejectedValue(new Error('connection refused'));

    const error = await failureOf(controllerWith(queryRaw));

    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(error.getStatus()).toBe(503);
  });

  it('logs the reason but does not leak it in the response', async () => {
    const queryRaw = jest
      .fn()
      .mockRejectedValue(
        new Error('password authentication failed for user "x"'),
      );

    const error = await failureOf(controllerWith(queryRaw));

    expect(error.getResponse()).toEqual({ status: 'unavailable' });
    expect(JSON.stringify(error.getResponse())).not.toContain('password');
    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining('password authentication failed'),
    );
  });
});
