import { Container } from "@/components/Container";
import { SetupForm } from "@/components/SetupForm";
import { constructMetadata } from "@/lib/metadata";

export const metadata = constructMetadata({
  title: "Set up your access",
  path: "/access/setup",
  noIndex: true,
});

export default function SetupPage() {
  return (
    <Container className="max-w-xl py-16 md:py-24">
      <h1 className="text-title mb-4 font-bold tracking-tight">Set up your access</h1>
      <p className="text-muted-foreground mb-8">
        Enter your email and choose a password. You&apos;ll use them to sign in on any other device.
      </p>
      <SetupForm />
    </Container>
  );
}
