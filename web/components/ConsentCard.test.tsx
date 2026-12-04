// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConsentCard, openConsentEvent } from "./ConsentCard";

const card = () => screen.queryByRole("dialog", { name: "Privacy choices" });
const lastConsent = () => Array.from(window.dataLayer!.at(-1) as ArrayLike<unknown>);
const reopen = () =>
  act(() => {
    window.dispatchEvent(new Event(openConsentEvent));
  });

beforeEach(() => {
  window.dataLayer = [];
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("ConsentCard", () => {
  it("stays hidden on a first visit", () => {
    render(<ConsentCard />);
    expect(card()).not.toBeInTheDocument();
  });

  it("opens from the open event with analytics on when nothing is stored", () => {
    render(<ConsentCard />);
    reopen();

    expect(card()).toBeInTheDocument();
    expect(screen.getByText("Google Analytics counts visits here.")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: /Analytics/ })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    expect(screen.getByRole("switch", { name: /Ads/ })).toHaveAttribute("aria-checked", "false");
  });

  it("opens with the stored choice selected", () => {
    localStorage.setItem("consent", '{"v":1,"analytics":false,"ads":false}');
    render(<ConsentCard />);
    reopen();

    expect(screen.getByRole("switch", { name: /Analytics/ })).toHaveAttribute(
      "aria-checked",
      "false"
    );
  });

  it("turning Analytics off and saving opts out", () => {
    render(<ConsentCard />);
    reopen();
    fireEvent.click(screen.getByRole("switch", { name: /Analytics/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(localStorage.getItem("consent")).toBe('{"v":1,"analytics":false,"ads":false}');
    expect(lastConsent()).toEqual([
      "consent",
      "update",
      {
        analytics_storage: "denied",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
      },
    ]);
    expect(card()).not.toBeInTheDocument();
  });

  it("Save with Ads on grants the ad signals", () => {
    render(<ConsentCard />);
    reopen();
    fireEvent.click(screen.getByRole("switch", { name: /Ads/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(localStorage.getItem("consent")).toBe('{"v":1,"analytics":true,"ads":true}');
    expect(lastConsent()[2]).toMatchObject({ ad_storage: "granted", ad_user_data: "granted" });
  });

  it("Escape closes it without saving", () => {
    render(<ConsentCard />);
    reopen();
    fireEvent.keyDown(card()!, { key: "Escape" });

    expect(card()).not.toBeInTheDocument();
    expect(localStorage.getItem("consent")).toBeNull();
    expect(window.dataLayer).toEqual([]);
  });
});
