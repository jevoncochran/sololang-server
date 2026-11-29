import { HttpException } from '@nestjs/common';
import {
  AiExtractVocabularyResponse,
  AiServiceClient,
  ExtractVocabularyRequest,
} from './ai-service.client';

const OK_BODY: AiExtractVocabularyResponse = {
  items: [],
  pageNotes: null,
  meta: { model: 'test-model', promptVersion: 'extract-vocabulary/v2' },
};

const REQUEST: ExtractVocabularyRequest = {
  image: {
    buffer: Buffer.from('fake-jpeg-bytes'),
    mimeType: 'image/jpeg',
    filename: 'page.jpg',
  },
  targetLanguage: 'ar',
  nativeLanguage: 'en',
  categories: [{ id: 'cat-1', name: 'Nature' }],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function failureOf(client: AiServiceClient, request = REQUEST) {
  try {
    await client.extractVocabulary(request);
  } catch (error) {
    if (error instanceof HttpException) {
      return { status: error.getStatus(), message: error.message };
    }
    throw error;
  }
  throw new Error('expected the call to fail');
}

describe('AiServiceClient', () => {
  const originalEnv = { ...process.env };
  let fetchMock: jest.SpyInstance;
  let client: AiServiceClient;

  beforeEach(() => {
    process.env.AI_SERVICE_TOKEN = 'secret-token';
    process.env.AI_SERVICE_URL = 'http://ai.test:9000/';
    fetchMock = jest.spyOn(global, 'fetch');
    client = new AiServiceClient();
    // Keep expected failures out of the test output.
    jest.spyOn(client['logger'], 'warn').mockImplementation();
    jest.spyOn(client['logger'], 'error').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.env = { ...originalEnv };
  });

  it('sends the photo, languages, categories and the service token', async () => {
    fetchMock.mockResolvedValue(json(OK_BODY));

    const result = await client.extractVocabulary(REQUEST);

    expect(result).toEqual(OK_BODY);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://ai.test:9000/v1/extract-vocabulary');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'X-Service-Token': 'secret-token' });
    const form = init.body as FormData;
    const image = form.get('image') as File;
    expect(image.name).toBe('page.jpg');
    expect(image.type).toBe('image/jpeg');
    expect(image.size).toBe(REQUEST.image.buffer.length);
    expect(form.get('targetLanguage')).toBe('ar');
    expect(form.get('nativeLanguage')).toBe('en');
    expect(JSON.parse(form.get('categories') as string)).toEqual(
      REQUEST.categories,
    );
  });

  it('leaves the categories field out when the learner has none', async () => {
    fetchMock.mockResolvedValue(json(OK_BODY));

    await client.extractVocabulary({ ...REQUEST, categories: [] });

    const form = fetchMock.mock.calls[0][1].body as FormData;
    expect(form.has('categories')).toBe(false);
  });

  it('uses the default URL when none is configured', async () => {
    delete process.env.AI_SERVICE_URL;
    fetchMock.mockResolvedValue(json(OK_BODY));

    await client.extractVocabulary(REQUEST);

    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://localhost:8000/v1/extract-vocabulary',
    );
  });

  it('answers 503 without calling out when the token is not set', async () => {
    delete process.env.AI_SERVICE_TOKEN;

    expect(await failureOf(client)).toMatchObject({ status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('passes through the learner-facing message for an unusable photo', async () => {
    for (const status of [400, 413, 415]) {
      fetchMock.mockResolvedValueOnce(
        json(
          {
            code: 'invalid_image',
            detail: 'The file is not a readable image.',
          },
          status,
        ),
      );
      expect(await failureOf(client)).toEqual({
        status,
        message: 'The file is not a readable image.',
      });
    }
  });

  it('maps a model refusal to 422 with a friendly message', async () => {
    fetchMock.mockResolvedValue(
      json({ code: 'refusal', detail: 'internal refusal text' }, 422),
    );

    const failure = await failureOf(client);

    expect(failure.status).toBe(422);
    expect(failure.message).not.toContain('internal refusal text');
  });

  it('maps a rejected token to 502 and does not leak details', async () => {
    fetchMock.mockResolvedValue(
      json({ detail: 'Invalid or missing service token' }, 401),
    );

    const failure = await failureOf(client);

    expect(failure.status).toBe(502);
    expect(failure.message).not.toContain('token');
  });

  it('maps model outages and server errors to 503', async () => {
    for (const [status, code] of [
      [503, 'llm_unavailable'],
      [502, 'incomplete'],
      [500, undefined],
    ] as const) {
      fetchMock.mockResolvedValueOnce(
        json({ code, detail: 'secret internals' }, status),
      );
      const failure = await failureOf(client);
      expect(failure.status).toBe(503);
      expect(failure.message).not.toContain('secret internals');
    }
  });

  it('maps an unreachable service to 503', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    expect(await failureOf(client)).toMatchObject({ status: 503 });
  });

  it('maps a timeout to 504', async () => {
    const timeout = new Error('timed out');
    timeout.name = 'TimeoutError';
    fetchMock.mockRejectedValue(timeout);

    expect(await failureOf(client)).toMatchObject({ status: 504 });
  });

  it('answers 502 when the response is not the expected shape', async () => {
    for (const body of [
      {},
      { items: 'nope', meta: OK_BODY.meta },
      { items: [] },
      null,
    ]) {
      fetchMock.mockResolvedValueOnce(json(body));
      expect(await failureOf(client)).toMatchObject({ status: 502 });
    }
  });
});
