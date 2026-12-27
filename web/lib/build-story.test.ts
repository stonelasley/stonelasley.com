import { describe, expect, it, vi } from "vitest";
import type { Post } from "./api";
import { buildStoryHref } from "./build-story";

describe("buildStoryHref", () => {
  it("points at the Post when it exists", async () => {
    const lookup = vi.fn().mockResolvedValue({ slug: "how-this-site-was-built" } as Post);

    expect(await buildStoryHref(lookup)).toBe("/ai-development/how-this-site-was-built");
    expect(lookup).toHaveBeenCalledWith("ai-development", "how-this-site-was-built");
  });

  it("is null when the Post isn't published, so the button stays hidden", async () => {
    expect(await buildStoryHref(vi.fn().mockResolvedValue(null))).toBeNull();
  });
});
