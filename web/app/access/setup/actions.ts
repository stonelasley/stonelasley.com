"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getYourContent, setUpLogin, type SetupProblem } from "@/lib/api";
import { accessCookie, accessCookieOptions } from "@/lib/access";

export interface SetupState {
  problem: SetupProblem | null;
  email: string;
}

/** Sets up the login and opens the Client's plan: the Post itself when there's one, otherwise their list. */
export async function setUp(_previous: SetupState, form: FormData): Promise<SetupState> {
  const email = String(form.get("email") ?? "");
  // Without a site key there's no widget and no field. An empty field is a widget that hasn't passed.
  const check = String(form.get("cf-turnstile-response") ?? "local");
  if (!check) return { problem: { error: "unchecked" }, email };
  const result = await setUpLogin(
    String(form.get("token") ?? ""),
    email,
    String(form.get("password") ?? ""),
    check
  );
  if ("error" in result) {
    return { problem: result, email };
  }
  const https = (await headers()).get("x-forwarded-proto") === "https";
  (await cookies()).set(
    accessCookie,
    result.session,
    accessCookieOptions(https, result.maxAgeSeconds)
  );
  const posts = (await getYourContent(result.session))?.posts ?? [];
  redirect(posts.length === 1 ? `/${posts[0].area}/${posts[0].slug}` : "/your-content");
}
