const filler = new Set('a an the i my me we our it they them this that did do does is are was were where what when who how put leave left keep kept find show tell remember can could you please about of for in on at to with last today yesterday'.split(' '));

const aliases: Record<string, string> = { spectacles: 'glasses', eyeglasses: 'glasses', specs: 'glasses', visited: 'visit', visits: 'visit' };

function words(value: string) {
  return (value.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? []).map(word => aliases[word] ?? word);
}

export function findEntries<T extends { text: string; recordedAt: string }>(entries: T[], query: string): T[] {
  const terms = [...new Set(words(query).filter(word => !filler.has(word)))];
  if (!terms.length) return [];
  return entries.filter(entry => {
    const content = new Set(words(entry.text));
    return terms.every(term => content.has(term));
  }).sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt));
}
