import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { ClientAccessControls } from "@/components/ClientAccessControls";
import { Container } from "@/components/Container";
import { DraftBadge } from "@/components/DraftBadge";
import { getClients, type ClientList } from "@/lib/api";
import { accessCookie } from "@/lib/access";
import { accessStatus } from "@/lib/clients";
import { constructMetadata } from "@/lib/metadata";
import { formatDate } from "@/lib/utils";

// Only the owner's session gets a list back; for anyone else this page doesn't exist.
export const dynamic = "force-dynamic";

export const metadata = constructMetadata({ title: "Clients", path: "/clients", noIndex: true });

function Posts({ posts }: { posts: ClientList["posts"] }) {
  return posts.length === 0 ? (
    <p className="text-muted-foreground text-small">Nothing shared yet.</p>
  ) : (
    <ul className="space-y-1">
      {posts.map((post) => (
        <li key={`${post.area}/${post.slug}`}>
          <Link href={`/${post.area}/${post.slug}`} prefetch={false} className="underline">
            {post.title}
          </Link>{" "}
          <span className="text-muted-foreground text-small">{formatDate(post.date)}</span>{" "}
          {post.draft && <DraftBadge />}
        </li>
      ))}
    </ul>
  );
}

export default async function ClientsPage() {
  const session = (await cookies()).get(accessCookie)?.value;
  const list = session ? await getClients(session) : null;
  if (!list) notFound();
  const shared = list.posts.filter((post) => post.clientId === null);

  return (
    <Container className="max-w-3xl py-16 md:py-24">
      <h1 className="text-title mb-4 font-bold tracking-tight">Clients</h1>
      <p className="text-muted-foreground mb-12">
        Open a plan to read it as its Client will, then send them an invite link.
      </p>
      <ul className="space-y-12">
        {list.clients.map((client) => (
          <li key={client.id} className="space-y-4">
            <div>
              <h2 className="text-heading font-bold">
                {client.name}
                {client.owner && " (you)"}
              </h2>
              <p className="text-muted-foreground text-small">{accessStatus(client)}</p>
            </div>
            <Posts posts={list.posts.filter((post) => post.clientId === client.id)} />
            <ClientAccessControls
              clientId={client.id}
              name={client.name}
              canRevoke={
                !client.owner &&
                (client.hasLogin || client.hasAccessCode || client.inviteExpiresAt !== null)
              }
            />
          </li>
        ))}
      </ul>
      {shared.length > 0 && (
        <section className="mt-16 space-y-4">
          <h2 className="text-heading font-bold">Shared with every Client</h2>
          <Posts posts={shared} />
        </section>
      )}
    </Container>
  );
}
