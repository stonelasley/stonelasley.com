import { Container } from "@/components/Container";
import { FormField, submitClassName } from "@/components/FormField";
import { Turnstile } from "@/components/Turnstile";
import { constructMetadata } from "@/lib/metadata";

export const metadata = constructMetadata({
  title: "Forgot your password",
  path: "/access/forgot",
  noIndex: true,
});

interface ForgotPageProps {
  searchParams: Promise<{ sent?: string }>;
}

export default async function ForgotPage({ searchParams }: ForgotPageProps) {
  const { sent } = await searchParams;
  return (
    <Container className="max-w-xl py-16 md:py-24">
      <h1 className="text-title mb-4 font-bold tracking-tight">Forgot your password?</h1>
      {sent ? (
        <p role="status" className="border-border bg-card rounded-md border p-4">
          If that email has a login, a link to choose a new password is on its way. It works for the
          next hour. If nothing arrives, ask Stone for a new link.
        </p>
      ) : (
        <>
          <p className="text-muted-foreground mb-8">
            Enter the email you sign in with, and you&apos;ll get a link to choose a new one.
          </p>
          <form action="/access/forgot/send" method="post" className="space-y-4">
            <FormField
              id="email"
              name="email"
              label="Email"
              type="email"
              autoComplete="username"
              required
            />
            <Turnstile />
            <button type="submit" className={submitClassName}>
              Email me a link
            </button>
          </form>
        </>
      )}
    </Container>
  );
}
