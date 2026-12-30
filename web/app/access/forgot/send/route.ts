import { NextResponse } from "next/server";
import { requestReset } from "@/lib/api";

export async function POST(request: Request) {
  const form = await request.formData();
  await requestReset(
    String(form.get("email") ?? ""),
    String(form.get("cf-turnstile-response") ?? "local")
  );
  return NextResponse.redirect(new URL("/access/forgot?sent=1", request.url), 303);
}
