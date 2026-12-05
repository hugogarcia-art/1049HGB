import { Injectable, Logger } from '@nestjs/common';
import { classifyContact, type ClassificationInput, type ClassificationResult } from '@sr/shared';
import { IntegrationsService } from '../integrations/integrations.service';

@Injectable()
export class AiClassificationService {
  private readonly logger = new Logger(AiClassificationService.name);

  constructor(private readonly integrations: IntegrationsService) {}

  async classify(input: ClassificationInput, tenantId: string): Promise<ClassificationResult> {
    const fallback = classifyContact(input);
    try {
      const { apiKey, model } = await this.integrations.getOpenAiCredentials(tenantId);
      if (!apiKey) return fallback;
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                'Clasifica un contacto comercial de WhatsApp. Responde SOLO JSON con: classification (new|interested|hot|cold|buyer|frequent|vip|inactive|recovered), interestLevel (0-100), score (0-100), reason (texto breve).',
            },
            {
              role: 'user',
              content: JSON.stringify({
                messages: input.messages.slice(-20),
                lastInteractionAt: input.lastInteractionAt,
                purchaseVerified: input.purchaseVerified,
                purchaseCount: input.purchaseCount,
                totalSpent: input.totalSpent,
                previousClassification: input.previousClassification,
              }),
            },
          ],
        }),
      });
      if (!response.ok) throw new Error(`OpenAI ${response.status}`);
      const json: any = await response.json();
      const content = json?.choices?.[0]?.message?.content;
      const parsed = JSON.parse(content);
      return {
        classification: parsed.classification ?? input.previousClassification ?? 'new',
        interestLevel: Number(parsed.interestLevel ?? 0),
        score: Number(parsed.score ?? 0),
        reason: String(parsed.reason ?? 'Clasificado por IA'),
      };
    } catch (error) {
      this.logger.warn(`Fallo IA, usando reglas deterministas: ${(error as Error).message}`);
      return fallback;
    }
  }
}
