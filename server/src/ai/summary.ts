import type { InningsScoreboard } from '../types.js';
import { callLlm } from './provider.js';

export interface GeneratedSummary {
  headline: string;
  highlights: [string, string, string];
  source: 'ai' | 'grounded-engine';
}

export function buildGroundedInningsSummary(inn: InningsScoreboard): GeneratedSummary {
  const headline = `${inn.battingTeam} finish on ${inn.runs}/${inn.wickets} in ${inn.overs} overs (RR ${inn.runRate})`;

  const topBatter = [...inn.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const topBowler = [...inn.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  const biggestOver = [...inn.overTotals].sort((a, b) => b.runs - a.runs)[0];

  const h1 = topBatter
    ? `${topBatter.name} top-scored with ${topBatter.runs} off ${topBatter.balls} balls (${topBatter.fours}×4, ${topBatter.sixes}×6, SR ${topBatter.strikeRate}).`
    : `${inn.battingTeam} totaled ${inn.fours} fours and ${inn.sixes} sixes across ${inn.overs} overs.`;

  const h2 = topBowler
    ? `${topBowler.name} led the attack with ${topBowler.wickets}/${topBowler.runs} in ${topBowler.overs} overs (econ ${topBowler.economy}).`
    : `${inn.bowlingTeam} conceded ${inn.extras} extras (${inn.wides} wides, ${inn.noBalls} no-balls).`;

  const h3 = biggestOver
    ? `Momentum peak: over ${biggestOver.over} yielded ${biggestOver.runs} run${biggestOver.runs === 1 ? '' : 's'} with ${biggestOver.wickets} wicket${biggestOver.wickets === 1 ? '' : 's'}.`
    : `${inn.battingTeam} closed with ${inn.extras} extras included in the total.`;

  return {
    headline,
    highlights: [h1, h2, h3],
    source: 'grounded-engine',
  };
}

export async function generateInningsSummary(inn: InningsScoreboard): Promise<GeneratedSummary> {
  const fallback = buildGroundedInningsSummary(inn);

  const facts = {
    battingTeam: inn.battingTeam,
    bowlingTeam: inn.bowlingTeam,
    runs: inn.runs,
    wickets: inn.wickets,
    overs: inn.overs,
    runRate: inn.runRate,
    extras: inn.extras,
    fours: inn.fours,
    sixes: inn.sixes,
    topBatters: [...inn.batters].sort((a, b) => b.runs - a.runs).slice(0, 3),
    topBowlers: [...inn.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs).slice(0, 3),
    overTotals: inn.overTotals,
  };

  const llm = await callLlm(
    [
      {
        role: 'system',
        content:
          'Summarize this completed cricket innings using ONLY the numbers and names in the JSON. Return ONLY valid JSON: {"headline":"...","highlights":["...","...","..."]} with EXACTLY 3 crisp one-sentence highlights. Never invent any number not in the JSON.',
      },
      {
        role: 'user',
        content: JSON.stringify(facts),
      },
    ],
    { maxTokens: 200, temperature: 0.2, timeoutMs: 3500 }
  );

  if (!llm) return fallback;

  try {
    const match = /\{[\s\S]*\}/.exec(llm.text);
    if (!match) return fallback;
    const parsed = JSON.parse(match[0]) as { headline?: string; highlights?: string[] };
    if (
      typeof parsed.headline === 'string' &&
      Array.isArray(parsed.highlights) &&
      parsed.highlights.length === 3 &&
      parsed.highlights.every((h) => typeof h === 'string' && h.trim().length > 0)
    ) {
      const candidateText = `${parsed.headline} ${parsed.highlights.join(' ')}`;
      if (!containsOnlyFactNumbers(candidateText, facts)) {
        return fallback;
      }
      return {
        headline: parsed.headline.trim(),
        highlights: [parsed.highlights[0].trim(), parsed.highlights[1].trim(), parsed.highlights[2].trim()],
        source: 'ai',
      };
    }
    return fallback;
  } catch {
    return fallback;
  }
}

function collectNumbers(val: unknown, out = new Set<string>()): Set<string> {
  if (typeof val === 'number' && Number.isFinite(val)) {
    out.add(String(val));
    out.add(String(Math.round(val)));
    if (!Number.isInteger(val)) {
      out.add(val.toFixed(1));
      out.add(val.toFixed(2));
    }
    return out;
  }
  if (typeof val === 'string') {
    val.match(/\d+(?:\.\d+)?/g)?.forEach((n) => out.add(n));
    return out;
  }
  if (Array.isArray(val)) {
    val.forEach((v) => collectNumbers(v, out));
    return out;
  }
  if (val && typeof val === 'object') {
    Object.values(val).forEach((v) => collectNumbers(v, out));
  }
  return out;
}

function containsOnlyFactNumbers(text: string, facts: unknown): boolean {
  const allowed = collectNumbers(facts);
  ['0', '1', '2', '3', '4', '6'].forEach((n) => allowed.add(n));
  const mentioned = text.match(/\d+(?:\.\d+)?/g) ?? [];
  return mentioned.every((n) => allowed.has(n) || allowed.has(String(Number(n))));
}
