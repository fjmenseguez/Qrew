import { HttpStatus, Injectable } from '@nestjs/common';
import { loadEnv } from '@qrew/config';
import { MODULE_KEYS, type AiGatewayStatus } from '@qrew/types';
import { AppException, moduleNotEnabled } from '../../common/app.exception.js';

export interface AiCompletionRequest {
  organizationId: string;
  modules: string[];
  prompt: string;
  systemPrompt?: string;
  maxTokens?: number;
}

export interface AiCompletionResponse {
  text: string;
  provider: string;
  model: string;
}

export interface AiProviderAdapter {
  readonly name: string;
  complete(request: AiCompletionRequest): Promise<AiCompletionResponse>;
}

@Injectable()
export class AiGatewayService {
  private readonly adapter: AiProviderAdapter | null = null;

  status(): AiGatewayStatus {
    const env = loadEnv();
    const enabled = env.AI_GATEWAY_ENABLED && this.adapter !== null;
    return {
      enabled,
      provider: enabled ? (this.adapter?.name ?? (env.AI_PROVIDER || null)) : null,
    };
  }

  isEnabled(): boolean {
    return this.status().enabled;
  }

  async complete(request: AiCompletionRequest): Promise<AiCompletionResponse> {
    if (!request.modules.includes(MODULE_KEYS.AI)) {
      throw moduleNotEnabled(MODULE_KEYS.AI);
    }
    if (!this.isEnabled() || !this.adapter) {
      throw new AppException(
        'AI_DISABLED',
        'AI Gateway is not enabled in this deployment.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return this.adapter.complete(request);
  }
}
