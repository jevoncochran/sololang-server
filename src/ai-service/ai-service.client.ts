import {
  BadGatewayException,
  GatewayTimeoutException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PartOfSpeech } from '../../generated/prisma/enums';

// The shapes below mirror sololang-ai's POST /v1/extract-vocabulary (camelCase JSON).

export interface AiCategoryRef {
  id: string;
  name: string;
  // What belongs in the category. Only the default categories have one; the AI uses it to choose
  // between categories that overlap.
  description?: string;
}

export interface AiSuggestedCategory {
  // null when the category does not exist yet (isNew).
  id: string | null;
  name: string;
  isNew: boolean;
}

export interface AiExtractedItem {
  targetTerm: string;
  nativeTerm: string;
  transliteration: string;
  partOfSpeech: PartOfSpeech;
  notes: string | null;
  exampleSentence: string;
  exampleTranslation: string;
  confidence: 'HIGH' | 'LOW';
  suggestedCategory: AiSuggestedCategory | null;
  warnings: string[];
}

export interface AiExtractVocabularyResponse {
  items: AiExtractedItem[];
  pageNotes: string | null;
  // Which model and prompt produced this; saved with the items so results stay traceable.
  meta: { model: string; promptVersion: string };
}

export interface ExtractVocabularyRequest {
  image: { buffer: Buffer; mimeType: string; filename: string };
  targetLanguage: string;
  nativeLanguage: string;
  categories: AiCategoryRef[];
}

const DEFAULT_AI_SERVICE_URL = 'http://localhost:8000';
// The AI service can retry a slow model call itself, so allow it plenty of time.
const REQUEST_TIMEOUT_MS = 120_000;

/** The only code in this server that talks to sololang-ai. */
@Injectable()
export class AiServiceClient {
  private readonly logger = new Logger(AiServiceClient.name);

  async extractVocabulary(
    request: ExtractVocabularyRequest,
  ): Promise<AiExtractVocabularyResponse> {
    const token = process.env.AI_SERVICE_TOKEN;
    if (!token) {
      this.logger.error(
        'AI_SERVICE_TOKEN is not set, so photo import is unavailable',
      );
      throw new ServiceUnavailableException(
        'Photo import is not set up on this server.',
      );
    }
    const baseUrl = (
      process.env.AI_SERVICE_URL || DEFAULT_AI_SERVICE_URL
    ).replace(/\/+$/, '');

    const form = new FormData();
    form.append(
      'image',
      new Blob([new Uint8Array(request.image.buffer)], {
        type: request.image.mimeType,
      }),
      request.image.filename,
    );
    form.append('targetLanguage', request.targetLanguage);
    form.append('nativeLanguage', request.nativeLanguage);
    if (request.categories.length > 0) {
      form.append('categories', JSON.stringify(request.categories));
    }

    let response: Response;
    try {
      response = await fetch(`${baseUrl}/v1/extract-vocabulary`, {
        method: 'POST',
        headers: { 'X-Service-Token': token },
        body: form,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        this.logger.warn(`AI service timed out after ${REQUEST_TIMEOUT_MS} ms`);
        throw new GatewayTimeoutException(
          'Reading the photo took too long. Please try again.',
        );
      }
      this.logger.error(
        `AI service unreachable at ${baseUrl}: ${String(error)}`,
      );
      throw new ServiceUnavailableException(
        'Photo reading is temporarily unavailable.',
      );
    }

    if (!response.ok) {
      throw await this.toHttpException(response);
    }

    const data: unknown = await response.json().catch(() => null);
    if (!isExtractResponse(data)) {
      this.logger.error(
        'AI service returned a response in an unexpected shape',
      );
      throw new BadGatewayException(
        'Photo reading returned an unexpected response.',
      );
    }
    return data;
  }

  // Internal details stay in the log; the client only gets a message it can act on.
  private async toHttpException(response: Response): Promise<HttpException> {
    const body: unknown = await response.json().catch(() => null);
    const code = readString(body, 'code');
    const detail = readString(body, 'detail');
    this.logger.warn(
      `AI service answered ${response.status} code=${code ?? '-'} detail=${detail}`,
    );

    if (code === 'invalid_image' && [400, 413, 415].includes(response.status)) {
      // These messages are written for the learner, e.g. "The file is not a readable image."
      return new HttpException(
        detail ?? 'The photo could not be used.',
        response.status,
      );
    }
    if (code === 'refusal') {
      return new UnprocessableEntityException(
        'The photo could not be processed. Try a clearer photo of a vocabulary list.',
      );
    }
    if (response.status === 401 || response.status === 422) {
      // Our own misconfiguration (wrong token) or a bug in this client, not the learner's fault.
      this.logger.error(
        `AI service rejected the request (${response.status}); check AI_SERVICE_TOKEN`,
      );
      return new BadGatewayException('Photo reading is not working right now.');
    }
    return new ServiceUnavailableException(
      'Photo reading is temporarily unavailable.',
    );
  }
}

function readString(body: unknown, key: string): string | undefined {
  if (typeof body === 'object' && body !== null && key in body) {
    const value = (body as Record<string, unknown>)[key];
    return typeof value === 'string' ? value : undefined;
  }
  return undefined;
}

function isExtractResponse(data: unknown): data is AiExtractVocabularyResponse {
  if (typeof data !== 'object' || data === null) return false;
  const candidate = data as Record<string, unknown>;
  const meta = candidate.meta as Record<string, unknown> | null | undefined;
  return (
    Array.isArray(candidate.items) &&
    typeof meta === 'object' &&
    meta !== null &&
    typeof meta.model === 'string' &&
    typeof meta.promptVersion === 'string'
  );
}
