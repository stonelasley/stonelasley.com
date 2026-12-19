// The decision log on /lab: the ADRs in docs/adr, read when the site is built (lib/lab.ts).

export interface Adr {
  number: number;
  title: string;
  status: string; // accepted, or "superseded by ADR-NNNN"
  date: string; // YYYY-MM-DD, the day it reached master
  file: string; // its name in docs/adr
}

const ADR_FILE = /^(\d{4})-[a-z0-9-]+\.md$/;

/** Whether a file in docs/adr is an ADR (`NNNN-slug.md`) rather than a README or template. */
export function isAdrFile(file: string): boolean {
  return ADR_FILE.test(file);
}

/**
 * An ADR's number from its file name, its status and date from frontmatter, and its title from the first
 * heading. Throws naming the file when one is missing, so a new ADR without a date fails the build.
 */
export function parseAdr(file: string, markdown: string): Adr {
  const number = ADR_FILE.exec(file)?.[1];
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown)?.[1] ?? "";
  const field = (key: string) =>
    new RegExp(`^${key}:\\s*["']?(.+?)["']?\\s*$`, "m").exec(frontmatter)?.[1];
  const status = field("status");
  const date = field("date");
  const title = /^# (.+)$/m.exec(markdown)?.[1]?.trim();

  if (!number) throw new Error(`docs/adr/${file} isn't named NNNN-slug.md`);
  if (!status) throw new Error(`docs/adr/${file} has no status in its frontmatter`);
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(`docs/adr/${file} needs a date (YYYY-MM-DD) in its frontmatter`);
  }
  if (!title) throw new Error(`docs/adr/${file} has no # title`);

  return { number: Number(number), title, status, date, file };
}
