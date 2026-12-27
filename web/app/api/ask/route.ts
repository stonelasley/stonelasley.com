import { askSite } from "@/lib/api";
import { findArea } from "@/lib/areas";

// The palette asks from the browser through here, so the API stays server-side (ADR 0001).
export async function POST(request: Request) {
  let body: { question?: unknown; area?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400 });
  }
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!question) {
    return Response.json({ error: "question is required" }, { status: 400 });
  }
  const areaSlug = typeof body.area === "string" && body.area ? body.area : null;
  const area = areaSlug ? findArea(areaSlug) : undefined;
  if (areaSlug && !area) {
    return Response.json({ error: "unknown area" }, { status: 404 });
  }

  // Vercel sets x-real-ip to the reader's address; x-forwarded-for's first hop is the fallback.
  const visitor =
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    undefined;
  try {
    // The API owns the length limit; its 400 passes straight through.
    const result = await askSite(question, area?.slug, visitor);
    if (result === "limited") {
      return Response.json({ error: "too many questions" }, { status: 429 });
    }
    if (result === "invalid") {
      return Response.json({ error: "question too long" }, { status: 400 });
    }
    return Response.json(result);
  } catch (error) {
    console.error(error);
    return Response.json({ error: "ask unavailable" }, { status: 502 });
  }
}
