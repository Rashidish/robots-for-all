// The Claude API adapter (ADR-0018), through the official TypeScript SDK. The system prompt and
// the lesson come first and are marked for prompt caching; the questions come last. Thinking is
// adaptive with low effort: answers are short, and low effort keeps cost and wait down.
import Anthropic from '@anthropic-ai/sdk';
import type { JudgeAnswer, JudgeAsk, JudgeProvider } from '../judge.ts';
import type { AskInput, AskOutput, Provider } from './types.ts';

export function anthropicProvider(apiKey: string, fetchFn?: typeof fetch): Provider {
  const client = new Anthropic({
    apiKey,
    maxRetries: 1,
    timeout: 20_000,
    ...(fetchFn ? { fetch: fetchFn } : {})
  });
  return {
    async ask(input: AskInput): Promise<AskOutput> {
      const response = await client.messages.create({
        model: input.model,
        max_tokens: input.maxTokens,
        output_config: { effort: 'low' },
        system: [
          { type: 'text', text: input.system },
          { type: 'text', text: input.context, cache_control: { type: 'ephemeral' } }
        ],
        messages: input.turns.map((t) => ({ role: t.role, content: t.text }))
      });
      const text = response.content
        .flatMap((b) => (b.type === 'text' ? [b.text] : []))
        .join('\n')
        .trim();
      const u = response.usage;
      return {
        text,
        refused: response.stop_reason === 'refusal',
        usage: {
          input: u.input_tokens,
          cacheRead: u.cache_read_input_tokens ?? 0,
          cacheWrite: u.cache_creation_input_tokens ?? 0,
          output: u.output_tokens
        }
      };
    }
  };
}

/**
 * The project library's AI judge (project library §4b): photos and the project's words in one
 * call, the answer constrained to the checklist's JSON schema. Nothing here names the maker.
 */
export function anthropicJudge(
  apiKey: string,
  schema: Record<string, unknown>,
  fetchFn?: typeof fetch
): JudgeProvider {
  const client = new Anthropic({
    apiKey,
    maxRetries: 1,
    timeout: 60_000,
    ...(fetchFn ? { fetch: fetchFn } : {})
  });
  return {
    async judge(ask: JudgeAsk): Promise<JudgeAnswer> {
      const response = await client.messages.create({
        model: ask.model,
        max_tokens: 4000,
        output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
        system: [{ type: 'text', text: ask.system, cache_control: { type: 'ephemeral' } }],
        messages: [
          {
            role: 'user',
            content: [
              ...ask.images.map((img) => ({
                type: 'image' as const,
                source: { type: 'base64' as const, media_type: img.type, data: img.data }
              })),
              { type: 'text' as const, text: ask.text }
            ]
          }
        ]
      });
      const json = response.content
        .flatMap((b) => (b.type === 'text' ? [b.text] : []))
        .join('')
        .trim();
      const u = response.usage;
      return {
        json,
        refused: response.stop_reason === 'refusal',
        usage: {
          input: u.input_tokens,
          cacheRead: u.cache_read_input_tokens ?? 0,
          cacheWrite: u.cache_creation_input_tokens ?? 0,
          output: u.output_tokens
        }
      };
    }
  };
}
