import { describe, expect, it } from "vitest";
import { isAdrFile, parseAdr } from "./adrs";

const adr = `---
status: accepted
date: 2026-10-20
---

# The .NET API is the single gateway to Cloudflare

Posts live on Cloudflare.

## Considered Options
`;

describe("isAdrFile", () => {
  it("takes NNNN-slug.md and nothing else", () => {
    expect(isAdrFile("0001-dotnet-api-is-the-single-gateway-to-cloudflare.md")).toBe(true);
    expect(isAdrFile("README.md")).toBe(false);
    expect(isAdrFile("template.md")).toBe(false);
    expect(isAdrFile("0001-draft.txt")).toBe(false);
  });
});

describe("parseAdr", () => {
  it("reads the number from the file name, status and date from frontmatter, and the first heading", () => {
    expect(parseAdr("0001-dotnet-api.md", adr)).toEqual({
      number: 1,
      title: "The .NET API is the single gateway to Cloudflare",
      status: "accepted",
      date: "2026-10-20",
      file: "0001-dotnet-api.md",
    });
  });

  it("keeps a superseded status whole", () => {
    const superseded = adr.replace("status: accepted", "status: superseded by ADR-0009");
    expect(parseAdr("0004-x.md", superseded).status).toBe("superseded by ADR-0009");
  });

  it("takes quoted values and Windows line endings", () => {
    const crlf = adr.replace("date: 2026-10-20", 'date: "2026-10-20"').replaceAll("\n", "\r\n");
    expect(parseAdr("0002-x.md", crlf)).toMatchObject({ date: "2026-10-20", status: "accepted" });
  });

  it("fails naming the file when the date is missing, so a new ADR can't ship undated", () => {
    expect(() => parseAdr("0009-x.md", adr.replace("date: 2026-10-20\n", ""))).toThrow(
      "docs/adr/0009-x.md needs a date (YYYY-MM-DD) in its frontmatter"
    );
  });

  it("fails without a status or a title", () => {
    expect(() => parseAdr("0009-x.md", adr.replace("status: accepted\n", ""))).toThrow(
      "has no status"
    );
    expect(() => parseAdr("0009-x.md", adr.replace(/^# .+$/m, ""))).toThrow("has no # title");
  });
});
