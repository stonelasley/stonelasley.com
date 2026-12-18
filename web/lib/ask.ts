import type { AskSource } from "./api";

export type AnswerPart = { text: string } | { source: AskSource };

/**
 * An answer split at its [n] markers, each marker standing for the source it cites, so the page can link it. The API
 * already drops markers that cite nothing; one that slips through is dropped here too, with the space before it.
 */
export function answerParts(answer: string, sources: AskSource[]): AnswerPart[] {
  const byNumber = new Map(sources.map((source) => [source.number, source]));
  const parts: AnswerPart[] = [];
  const addText = (text: string) => {
    const last = parts.at(-1);
    if (last && "text" in last) last.text += text;
    else if (text) parts.push({ text });
  };
  let rest = 0;
  for (const marker of answer.matchAll(/(\s*)\[([0-9]{1,3})\]/g)) {
    const source = byNumber.get(Number(marker[2]));
    addText(answer.slice(rest, marker.index) + (source ? marker[1] : ""));
    if (source) parts.push({ source });
    rest = marker.index + marker[0].length;
  }
  addText(answer.slice(rest));
  return parts;
}
