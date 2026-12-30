import Link from "next/link";
import { cookies } from "next/headers";
import { AccessCodeForm } from "@/components/AccessCodeForm";
import { AccessUnlockEvent } from "@/components/AccessUnlockEvent";
import { Container } from "@/components/Container";
import { SignInForm } from "@/components/SignInForm";
import { getAccessClientName } from "@/lib/api";
import { accessCookie } from "@/lib/access";
import { constructMetadata } from "@/lib/metadata";

export const metadata = constructMetadata({ title: "Access", path: "/access", noIndex: true });

interface AccessPageProps {
  // unlocked=1 after an Access Code worked; error=sign-in after a login didn't, any other error after a code didn't
  searchParams: Promise<{ error?: string; unlocked?: string }>;
}

export const dynamic = "force-dynamic";

export default async function AccessPage({ searchParams }: AccessPageProps) {
  const { error, unlocked } = await searchParams;
  const session = (await cookies()).get(accessCookie)?.value;
  const clientName = unlocked && session ? await getAccessClientName(session) : null;
  const signInFailed = error === "sign-in";

  return (
    <Container className="max-w-xl py-16 md:py-24">
      <h1 className="text-title mb-4 font-bold tracking-tight">Access</h1>
      <p className="text-muted-foreground mb-8">
        Coaching Clients: sign in with the email and code you chose. You only need to do this once
        on each device.
      </p>

      {clientName && (
        <p role="status" className="border-border bg-card mb-6 rounded-md border p-4">
          Unlocked for {clientName}.{" "}
          <Link href="/your-content" className="underline">
            See your content
          </Link>
        </p>
      )}
      {error && (
        <p role="alert" className="border-destructive text-destructive mb-6 rounded-md border p-4">
          {signInFailed
            ? "That email and code didn't work. After five wrong tries, you'll need to wait 15 minutes."
            : "That code didn't work."}
        </p>
      )}

      <SignInForm />

      <details open={Boolean(error) && !signInFailed} className="mt-12">
        <summary className="text-small cursor-pointer font-medium">
          Have an Access Code from Stone?
        </summary>
        <div className="mt-4">
          <AccessCodeForm />
        </div>
      </details>

      {unlocked && <AccessUnlockEvent result="success" />}
      {error && <AccessUnlockEvent result="failure" />}
    </Container>
  );
}
