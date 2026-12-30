import Link from "next/link";
import { cookies } from "next/headers";
import { AccessUnlockEvent } from "@/components/AccessUnlockEvent";
import { Container } from "@/components/Container";
import { PostList } from "@/components/PostList";
import { SignInForm } from "@/components/SignInForm";
import { getYourContent } from "@/lib/api";
import { accessCookie } from "@/lib/access";
import { constructMetadata } from "@/lib/metadata";

// Per Client, so rendered per request and never cached.
export const dynamic = "force-dynamic";

export const metadata = constructMetadata({
  title: "Your content",
  path: "/your-content",
  noIndex: true,
});

interface YourContentPageProps {
  searchParams: Promise<{ unlocked?: string }>; // unlocked=1 straight after signing in
}

export default async function YourContentPage({ searchParams }: YourContentPageProps) {
  const { unlocked } = await searchParams;
  const session = (await cookies()).get(accessCookie)?.value;
  const content = session ? await getYourContent(session) : null;

  return (
    <Container className="py-16 md:py-24">
      <h1 className="text-title mb-4 font-bold tracking-tight">Your content</h1>
      {content ? (
        <>
          <p className="text-muted-foreground text-body mb-12">
            Everything shared with {content.clientName}.
            {content.owner && (
              <>
                {" "}
                <Link href="/clients" className="underline">
                  Manage Clients
                </Link>
              </>
            )}
          </p>
          <PostList posts={content.posts} />
          <form action="/access/sign-out" method="post" className="mt-12">
            <button type="submit" className="text-small underline">
              Sign out on this device
            </button>
          </form>
          {unlocked && <AccessUnlockEvent result="success" />}
        </>
      ) : (
        <div className="max-w-xl">
          <p className="text-muted-foreground mb-8">
            Sign in to see what Stone has shared with you. If he gave you an Access Code,{" "}
            <Link href="/access" className="underline">
              enter it here
            </Link>
            .
          </p>
          <SignInForm />
        </div>
      )}
    </Container>
  );
}
