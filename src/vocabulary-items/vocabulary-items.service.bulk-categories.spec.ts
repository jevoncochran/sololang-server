import { AiServiceClient } from '../ai-service/ai-service.client';
import { PrismaService } from '../prisma/prisma.service';
import { PhotoImportRateLimiter } from './photo-import';
import { VocabularyItemsService } from './vocabulary-items.service';

const USER_ID = 'user-1';
const ENROLLMENT_ID = '11111111-1111-4111-8111-111111111111';

function item(targetTerm: string, categoryNames: string[]) {
  return {
    targetTerm,
    nativeTerm: 'x',
    partOfSpeech: 'PHRASE' as const,
    categoryNames,
  };
}

function setup(existing: { id: string; name: string }[]) {
  const store = [...existing];
  const links: { vocabularyItemId: string; categoryId: string }[] = [];
  let nextItem = 0;
  const tx = {
    vocabularyItem: {
      create: jest
        .fn()
        .mockImplementation(() => ({ id: `item-${nextItem++}` })),
    },
    vocabularyItemCategory: {
      createMany: jest
        .fn()
        .mockImplementation(({ data }) => links.push(...data)),
    },
  };
  const prisma = {
    languageEnrollment: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ id: ENROLLMENT_ID, userId: USER_ID }),
    },
    category: {
      findMany: jest.fn().mockImplementation(({ where }) => {
        const names: string[] | undefined = where.name?.in;
        return names ? store.filter((c) => names.includes(c.name)) : [...store];
      }),
      createMany: jest.fn().mockImplementation(({ data }) => {
        for (const { name } of data) store.push({ id: `new-${name}`, name });
      }),
    },
    $transaction: jest.fn().mockImplementation((fn) => fn(tx)),
  };
  const service = new VocabularyItemsService(
    prisma as unknown as PrismaService,
    {} as AiServiceClient,
    new PhotoImportRateLimiter(),
  );
  return { prisma, service, links, store };
}

describe('bulk create: category names are always lowercase', () => {
  it('creates a new category in lowercase, once, however it was typed', async () => {
    const { service, prisma, links } = setup([]);

    const result = await service.createBulk(USER_ID, {
      languageEnrollmentId: ENROLLMENT_ID,
      items: [
        item('habari', ['Basic Phrases And Greetings']),
        item('asante', ['basic phrases and greetings']),
        item('kwaheri', ['  BASIC   phrases and greetings ']),
      ],
    });

    expect(result.created).toBe(3);
    expect(prisma.category.createMany).toHaveBeenCalledTimes(1);
    expect(prisma.category.createMany.mock.calls[0][0].data).toEqual([
      { userId: USER_ID, name: 'basic phrases and greetings' },
    ]);
    expect(new Set(links.map((l) => l.categoryId))).toEqual(
      new Set(['new-basic phrases and greetings']),
    );
    expect(links).toHaveLength(3);
  });

  it('reuses an existing category whatever capitals were typed', async () => {
    const { service, prisma, links } = setup([
      { id: 'cat-animals', name: 'animals' },
    ]);

    await service.createBulk(USER_ID, {
      languageEnrollmentId: ENROLLMENT_ID,
      items: [item('simba', ['Animals'])],
    });

    expect(prisma.category.createMany).not.toHaveBeenCalled();
    expect(links).toEqual([
      { vocabularyItemId: 'item-0', categoryId: 'cat-animals' },
    ]);
  });

  it('ignores a blank category name', async () => {
    const { service, prisma, links } = setup([]);

    await service.createBulk(USER_ID, {
      languageEnrollmentId: ENROLLMENT_ID,
      items: [item('simba', ['   '])],
    });

    expect(prisma.category.createMany).not.toHaveBeenCalled();
    expect(links).toEqual([]);
  });
});
