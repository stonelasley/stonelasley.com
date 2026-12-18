import { askSite } from "@/lib/api";

// The palette asks from the browser through here, so the API stays server-side (ADR 0001).
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const question =
    typeof body === "object" && body !== null && "question" in body ? body.question : undefined;
  if (typeof question !== "string") {
    return Response.json({ error: "question is required" }, { status: 400 });
  }
  try {
    const { status, result } = await askSite(question, visitorIp(request));
    if (result) {
      return Response.json(result);
    }
    // Empty or too long, too many questions, or today's budget spent: the palette says which.
    if (status === 400 || status === 429 || status === 503) {
      return Response.json({ error: "not answered" }, { status });
    }
    console.error(`POST /ask answered ${status}`);
  } catch (error) {
    console.error(error);
  }
  return Response.json({ error: "ask unavailable" }, { status: 502 });
}

// Vercel sets both headers to the address its edge saw, overwriting whatever the visitor sent.
function visitorIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0].trim();
  return request.headers.get("x-real-ip") || forwarded || null;
}
