import { config } from '../config.js';

export interface LlmMessage {
  role: 'system' | 'user';
  content: string;
}

export interface LlmResponse {
  text: string;
  provider: string;
}

// Remember the first working Groq model so subsequent calls skip any 404/deprecated model.
let activeGroqModel: string | null = null;
const GROQ_FALLBACK_MODELS = [
  'llama-3.3-70b-versatile',
  'openai/gpt-oss-20b',
  'openai/gpt-oss-120b',
  'llama-3.1-8b-instant',
];

function getGroqCandidates(): string[] {
  const ordered = activeGroqModel
    ? [activeGroqModel, config.groqModel, ...GROQ_FALLBACK_MODELS]
    : [config.groqModel, ...GROQ_FALLBACK_MODELS];
  return Array.from(new Set(ordered.filter(Boolean)));
}

/**
 * Minimal fetch-based multi-provider LLM client (Groq, Gemini, OpenRouter).
 * Returns null if no API key is configured, the request times out, or the provider errors —
 * callers always provide a deterministic grounded fallback so the app stays rock-solid.
 */
export async function callLlm(
  messages: LlmMessage[],
  options?: { maxTokens?: number; temperature?: number; timeoutMs?: number }
): Promise<LlmResponse | null> {
  if (config.aiProvider === 'none') return null;

  const timeoutMs = options?.timeoutMs ?? config.aiTimeoutMs;
  const maxTokens = options?.maxTokens ?? 180;
  const temperature = options?.temperature ?? 0.2;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (config.aiProvider === 'groq') {
      const candidates = getGroqCandidates();
      for (const model of candidates) {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.groqApiKey}`,
          },
          body: JSON.stringify({
            model,
            messages,
            // Reasoning models (e.g. gpt-oss) share completion budget with reasoning tokens
            max_tokens: model.startsWith('openai/gpt-oss') ? Math.max(maxTokens, 320) : maxTokens,
            temperature,
          }),
          signal: controller.signal,
        });

        if (res.ok) {
          const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
          const text = data.choices?.[0]?.message?.content?.trim();
          if (text) {
            activeGroqModel = model;
            return { text, provider: 'groq' };
          }
          continue;
        }

        if (!config.isTest) {
          console.error(`[ai-error] groq model=${model} status=${res.status}`);
        }
        // Try next candidate only when model is unavailable/not found; stop on auth/rate errors
        if (res.status !== 404 && res.status !== 400) {
          return null;
        }
      }
      return null;
    }

    if (config.aiProvider === 'openrouter') {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.openrouterApiKey}`,
        },
        body: JSON.stringify({
          model: config.openrouterModel,
          messages,
          max_tokens: maxTokens,
          temperature,
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        if (!config.isTest) {
          console.error(`[ai-error] openrouter model=${config.openrouterModel} status=${res.status}`);
        }
        return null;
      }
      const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const text = data.choices?.[0]?.message?.content?.trim();
      return text ? { text, provider: 'openrouter' } : null;
    }

    if (config.aiProvider === 'gemini') {
      const systemMsg = messages.find((m) => m.role === 'system')?.content ?? '';
      const userText = messages
        .filter((m) => m.role === 'user')
        .map((m) => m.content)
        .join('\n');

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.geminiModel)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: systemMsg ? { parts: [{ text: systemMsg }] } : undefined,
          contents: [{ role: 'user', parts: [{ text: userText }] }],
          generationConfig: {
            maxOutputTokens: maxTokens,
            temperature,
          },
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        if (!config.isTest) {
          console.error(`[ai-error] gemini model=${config.geminiModel} status=${res.status}`);
        }
        return null;
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      return text ? { text, provider: 'gemini' } : null;
    }

    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
