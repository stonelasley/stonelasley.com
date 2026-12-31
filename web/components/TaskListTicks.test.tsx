// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { hasTaskList, markdownToHtml } from "@/lib/markdown";
import { TaskListTicks, ticksStorageKey } from "./TaskListTicks";

const body = "- [ ] **Eggs** 14\n- [x] Oats 500 g";
let html = "";

beforeAll(async () => {
  html = await markdownToHtml(body);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const show = (inner = html) =>
  render(
    <article>
      <TaskListTicks postId="p1" />
      <div className="prose" dangerouslySetInnerHTML={{ __html: inner }} />
    </article>
  );
const box = (name: string) => screen.getByRole("checkbox", { name });

describe("TaskListTicks", () => {
  it("starts as the Post wrote it, then remembers ticks", () => {
    show();
    expect(box("Oats 500 g")).toBeChecked();
    fireEvent.click(box("Eggs 14"));
    cleanup();

    show();
    expect(box("Eggs 14")).toBeEnabled();
    expect(box("Eggs 14")).toBeChecked();
  });

  it("unticks an item whose amount changed", () => {
    show();
    fireEvent.click(box("Eggs 14"));
    cleanup();

    show(html.replace("14", "21"));
    expect(box("Eggs 21")).not.toBeChecked();
    expect(box("Oats 500 g")).toBeChecked();
  });

  it("clears every tick for the next shop", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Clear 1 ticked" }));

    expect(box("Oats 500 g")).not.toBeChecked();
    expect(localStorage.getItem(ticksStorageKey("p1"))).toBe("[]");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("applies only to Posts with a task list", () => {
    expect(hasTaskList(body)).toBe(true);
    expect(hasTaskList("- Eggs\n- Oats")).toBe(false);
  });
});
