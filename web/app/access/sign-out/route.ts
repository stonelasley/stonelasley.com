import { NextResponse } from "next/server";
import { accessCookie } from "@/lib/access";

/** Forgets this device. Other devices stay signed in. */
export async function POST(request: Request) {
  const response = NextResponse.redirect(new URL("/access", request.url), 303);
  response.cookies.delete(accessCookie);
  return response;
}
