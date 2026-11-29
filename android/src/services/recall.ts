import type { RecallResult, RecallSource } from '../../../shared/role2/contracts';

const filler = new Set('a an the i my me we our it they them this that did do does is are was were where what when who how put leave left keep kept find show tell remember can could you please about of for in on at to with last today yesterday'.split(' '));

const aliases = new Map([
  ['spectacles', 'glasses'], ['eyeglasses', 'glasses'], ['specs', 'glasses'],
  ['visited', 'visit'], ['visits', 'visit'],
]);

function words(value: string) {
  return (value.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? []).map(word => aliases.get(word) ?? word);
}

function matchesTerms(contentWords: string[], terms: string[]) {
  const content = new Set(contentWords);
  return terms.every(term => content.has(term));
}

export function findEntries<T extends { text: string; recordedAt: string }>(entries: T[], query: string): T[] {
  const terms = [...new Set(words(query).filter(word => !filler.has(word)))];
  if (!terms.length) return [];
  return entries.filter(entry => matchesTerms(words(entry.text), terms))
    .sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt));
}

export interface ConfirmedAlias {
  alias: string;
  canonicalName: string;
}

export function normalizeRecallAlias(value: string) {
  return words(value).join(' ');
}

function resolveAliases(tokens: string[], names: Map<string, string[]>) {
  const resolved: string[] = [];
  const longest = Math.max(1, ...Array.from(names.keys(), name => name.split(' ').length));
  for (let index = 0; index < tokens.length;) {
    let length = Math.min(longest, tokens.length - index);
    for (; length > 0; length--) {
      const alias = tokens.slice(index, index + length).join(' ');
      const candidates = names.get(alias);
      if (!candidates) continue;
      if (candidates.length > 1) return { ambiguous: alias, tokens: [] };
      resolved.push(...words(candidates[0]));
      break;
    }
    if (!length) resolved.push(tokens[index]);
    index += Math.max(1, length);
  }
  return { tokens: resolved };
}

export function recallConfirmedSources(
  sources: RecallSource[],
  query: string,
  confirmedAliases: ConfirmedAlias[],
): RecallResult {
  const names = new Map<string, string[]>();
  for (const { alias, canonicalName } of confirmedAliases) {
    const candidates = names.get(alias) ?? [];
    if (!candidates.includes(canonicalName)) candidates.push(canonicalName);
    names.set(alias, candidates);
  }
  const resolved = resolveAliases(words(query), names);
  if (resolved.ambiguous) {
    return { status: 'clarification', question: `Which ${resolved.ambiguous} do you mean?` };
  }
  const terms = [...new Set(resolved.tokens.filter(word => !filler.has(word)))];
  if (!terms.length) return { status: 'noMatch' };

  const match = sources.filter(source => {
    const resolvedSource = resolveAliases(words(source.quote), names);
    return matchesTerms(resolvedSource.ambiguous ? words(source.quote) : resolvedSource.tokens, terms);
  }).sort((a, b) => {
    const eventA = a.eventTime === null ? -Infinity : Date.parse(a.eventTime);
    const eventB = b.eventTime === null ? -Infinity : Date.parse(b.eventTime);
    return (eventB - eventA) || (Date.parse(b.recordedAt) - Date.parse(a.recordedAt))
      || (a.sourceEntryId < b.sourceEntryId ? -1 : Number(a.sourceEntryId > b.sourceEntryId));
  })[0];
  return match ? { status: 'match', source: match } : { status: 'noMatch' };
}
