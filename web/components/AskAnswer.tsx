"use client";

import Link from "next/link";
import { useState } from "react";
import type { AskResult, AskSource } from "@/lib/api";
import { answerParts } from "@/lib/ask";
import { cn } from "@/lib/utils";

// The API's cap on a question (Ask:MaxQuestionLength); a longer search isn't offered as one.
export const MAX_QUESTION_LENGTH = 300;

export type AskState =
  | { status: "loading" }
  | { status: "answered"; result: AskResult }
  | { status: "limited" } // too many questions from this visitor this minute
  | { status: "spent" } // the site's daily budget of model calls is used up
  | { status: "failed" };

/**
 * Asks the site a question, only on request since each one is a model call. The last question asked is remembered,
 * so its answer is back whenever the search box holds it again; `onSettled` runs when an answer or error lands.
 */
export function useAsk(question: string, onSettled: () => void) {
  const [asked, setAsked] = useState<{ question: string; state: AskState } | null>(null);
  const state = asked?.question === question ? asked.state : null;
  // Asking again is for when it went wrong; an answer or a question in flight isn't asked twice.
  const canAsk = state?.status !== "loading" && state?.status !== "answered";

  const ask = () => {
    if (!canAsk) return;
    setAsked({ question, state: { status: "loading" } });
    fetch("/api/ask", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question }),
    })
      .then(async (response): Promise<AskState> => {
        if (response.ok) return { status: "answered", result: await response.json() };
        if (response.status === 429) return { status: "limited" };
        if (response.status === 503) return { status: "spent" };
        return { status: "failed" };
      })
      .catch((): AskState => ({ status: "failed" }))
      .then((settled) => {
        // A newer question replaced this one while it was out; its answer isn't shown.
        setAsked((now) => (now?.question === question ? { question, state: settled } : now));
        onSettled();
      });
  };

  return { state, canAsk, ask };
}

/** The palette's "Ask" option, above the results: choosing it asks the search box's text as a question. */
export function AskOption({
  id,
  question,
  selected,
  onSelect,
  onHover,
}: {
  id: string;
  question: string;
  selected: boolean;
  onSelect: () => void;
  onHover: () => void;
}) {
  return (
    <li
      id={id}
      role="option"
      aria-selected={selected}
      onMouseEnter={onHover}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onSelect}
      className={cn("text-small mx-2 cursor-pointer rounded-md px-3 py-2", selected && "bg-accent")}
    >
      <span className="font-medium">Ask: {question}</span>
      <span className="text-muted-foreground ml-2">answered from my Posts</span>
    </li>
  );
}

/** One of the answer's sources, as an option in the palette's list. */
export function SourceOption({ source }: { source: AskSource }) {
  return (
    <span>
      <span className="text-muted-foreground mr-2">[{source.number}]</span>
      <span className="font-medium">{source.title}</span>
    </span>
  );
}

/**
 * Where the answer appears. It's always rendered, empty until a question is asked, so screen readers announce each
 * change politely: the wait, then the answer or why there isn't one.
 */
export function AskAnswer({
  state,
  onNavigate,
}: {
  state: AskState | null;
  onNavigate: () => void;
}) {
  return (
    <div
      aria-live="polite"
      data-testid="answer"
      className={cn("text-small", state && "border-border border-b px-5 py-3")}
    >
      {state?.status === "loading" && <p className="text-muted-foreground">Finding an answer…</p>}
      {state?.status === "answered" && (
        <p>
          {answerParts(state.result.answer, state.result.sources).map((part, index) =>
            "source" in part ? (
              <Link
                key={index}
                href={part.source.url}
                onClick={onNavigate}
                aria-label={`Source ${part.source.number}: ${part.source.title}`}
                className="text-muted-foreground hover:text-foreground underline underline-offset-2"
              >
                [{part.source.number}]
              </Link>
            ) : (
              <span key={index}>{part.text}</span>
            )
          )}
        </p>
      )}
      {state?.status === "limited" && (
        <p>That’s a lot of questions at once. Try again in a minute.</p>
      )}
      {state?.status === "spent" && (
        <p>Ask has answered all it can for today. Search still works.</p>
      )}
      {state?.status === "failed" && <p>Ask is unavailable right now.</p>}
    </div>
  );
}
