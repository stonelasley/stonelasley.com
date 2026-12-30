import Link from "next/link";
import { FormField, submitClassName } from "@/components/FormField";
import { Turnstile } from "@/components/Turnstile";

/** A Client's email and the code they chose. Posts to /access/sign-in. */
export function SignInForm() {
  return (
    <form action="/access/sign-in" method="post" className="space-y-4">
      <FormField
        id="email"
        name="email"
        label="Email"
        type="email"
        autoComplete="username"
        required
      />
      <FormField
        id="login-code"
        name="code"
        label="Your code"
        type="password"
        autoComplete="current-password"
        required
      />
      <Turnstile />
      <div className="flex items-center gap-4">
        <button type="submit" className={submitClassName}>
          Sign in
        </button>
        <Link href="/access/forgot" className="text-small underline">
          Forgot your code?
        </Link>
      </div>
    </form>
  );
}
