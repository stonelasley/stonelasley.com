import { AccessUnlockEvent } from "@/components/AccessUnlockEvent";
import { Container } from "@/components/Container";
import { SignInForm } from "@/components/SignInForm";
import { constructMetadata } from "@/lib/metadata";

export const metadata = constructMetadata({ title: "Access", path: "/access", noIndex: true });

interface AccessPageProps {
  searchParams: Promise<{ error?: string }>; // error=1 after a sign-in that didn't work
}

export default async function AccessPage({ searchParams }: AccessPageProps) {
  const { error } = await searchParams;

  return (
    <Container className="max-w-xl py-16 md:py-24">
      <h1 className="text-title mb-4 font-bold tracking-tight">Access</h1>
      <p className="text-muted-foreground mb-8">
        Coaching Clients: sign in with the email and password you chose. You only need to do this
        once on each device.
      </p>
      {error && (
        <p role="alert" className="border-destructive text-destructive mb-6 rounded-md border p-4">
          That email and password didn&apos;t work. After five wrong tries, you&apos;ll need to wait
          15 minutes.
        </p>
      )}
      <SignInForm />
      {error && <AccessUnlockEvent result="failure" />}
    </Container>
  );
}
