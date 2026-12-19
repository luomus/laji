export interface TextSegment {
  text: string;
  bold: boolean;
}

export const highlightName = (original: string | undefined, search: string, capitalize = false): TextSegment[] => {
  const words: { text: string; match?: RegExpMatchArray }[] = (original || '').split(' ').map(text => ({ text }));

  for (const searchWord of search.split(' ')) {
    if (!searchWord) {
      continue;
    }
    const escapedWord = searchWord.replace(/[/\-\\^$*+?.()|[\]{}]/g, '\\$&');
    const regexps = [new RegExp(`^${escapedWord}`, 'i'), new RegExp(`${escapedWord}$`, 'i')];
    for (const word of words) {
      if (word.match) {
        continue;
      }
      const match = word.text.match(regexps[0]) || word.text.match(regexps[1]);
      if (match) {
        word.match = match;
        break;
      }
    }
  }

  const segments = words.flatMap((word, index) => {
    const result: TextSegment[] = index ? [{ text: ' ', bold: false }] : [];
    if (word.match && word.match.index !== undefined) {
      const start = word.match.index;
      const end = start + word.match[0].length;
      result.push(
        { text: word.text.slice(0, start), bold: false },
        { text: word.text.slice(start, end), bold: true },
        { text: word.text.slice(end), bold: false }
      );
    } else {
      result.push({ text: word.text, bold: false });
    }
    return result;
  });

  if (capitalize) {
    const first = segments.find(segment => segment.text.length > 0);
    if (first) {
      first.text = first.text.charAt(0).toUpperCase() + first.text.slice(1);
    }
  }
  return segments;
};
