import { NextResponse } from "next/server";
import { signIn } from "@/lib/api";
import { accessCookie, accessCookieOptions } from "@/lib/access";

// The sign-in form posts here (it works without JavaScript, apart from Turnstile).
export async function POST(request: Request) {
  const form = await request.formData();
  const signedIn = await signIn(
    String(form.get("email") ?? ""),
    String(form.get("code") ?? ""),
    String(form.get("cf-turnstile-response") ?? "local")
  );
  if (!signedIn) {
    return NextResponse.redirect(new URL("/access?error=sign-in", request.url), 303);
  }
  const response = NextResponse.redirect(new URL("/your-content?unlocked=1", request.url), 303);
  response.cookies.set(
    accessCookie,
    signedIn.session,
    accessCookieOptions(new URL(request.url).protocol === "https:", signedIn.maxAgeSeconds)
  );
  return response;
}
