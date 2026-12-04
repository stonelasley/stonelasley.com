// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConsentCard, openConsentEvent } from "./ConsentCard";

const card = () => screen.queryByRole("dialog", { name: "Privacy choices" });
const lastConsent = () => Array.from(window.dataLayer!.at(-1) as ArrayLike<unknown>);

beforeEach(() => {
  window.dataLayer = [];
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("ConsentCard", () => {
  it("shows when no choice is stored", () => {
    render(<ConsentCard />);
    expect(card()).toBeInTheDocument();
    expect(screen.getByText("Okay to count your visit in Google Analytics?")).toBeInTheDocument();
  });

  it("stays hidden when a choice is stored", () => {
    localStorage.setItem("consent", '{"v":1,"analytics":false,"ads":false}');
    render(<ConsentCard />);
    expect(card()).not.toBeInTheDocument();
  });

  it("Allow saves analytics only and updates consent", () => {
    render(<ConsentCard />);
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));

    expect(localStorage.getItem("consent")).toBe('{"v":1,"analytics":true,"ads":false}');
    expect(lastConsent()).toEqual([
      "consent",
      "update",
      {
        analytics_storage: "granted",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
      },
    ]);
    expect(card()).not.toBeInTheDocument();
  });

  it("Decline saves all denied", () => {
    render(<ConsentCard />);
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));

    expect(localStorage.getItem("consent")).toBe('{"v":1,"analytics":false,"ads":false}');
    expect(lastConsent()[2]).toMatchObject({ analytics_storage: "denied" });
  });

  it("Details then Save with Ads on grants the ad signals", () => {
    render(<ConsentCard />);
    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    const ads = screen.getByRole("switch", { name: /Ads/ });
    expect(ads).toHaveAttribute("aria-checked", "false");
    fireEvent.click(ads);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(localStorage.getItem("consent")).toBe('{"v":1,"analytics":false,"ads":true}');
    expect(lastConsent()[2]).toMatchObject({ ad_storage: "granted", ad_user_data: "granted" });
  });

  it("reopens from the open event with the stored choice selected", () => {
    localStorage.setItem("consent", '{"v":1,"analytics":true,"ads":false}');
    render(<ConsentCard />);
    act(() => {
      window.dispatchEvent(new Event(openConsentEvent));
    });

    expect(card()).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: /Analytics/ })).toHaveAttribute(
      "aria-checked",
      "true"
    );
  });

  it("Escape closes a reopened card without saving", () => {
    localStorage.setItem("consent", '{"v":1,"analytics":true,"ads":false}');
    render(<ConsentCard />);
    act(() => {
      window.dispatchEvent(new Event(openConsentEvent));
    });
    fireEvent.keyDown(card()!, { key: "Escape" });

    expect(card()).not.toBeInTheDocument();
    expect(window.dataLayer).toEqual([]);
  });
});
