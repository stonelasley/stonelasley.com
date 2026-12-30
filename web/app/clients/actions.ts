"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { createInvite, revokeAccess } from "@/lib/api";
import { accessCookie } from "@/lib/access";

// The API checks that the session is the owner's on every call; these only pass it on.
async function session(): Promise<string> {
  return (await cookies()).get(accessCookie)?.value ?? "";
}

/** A new invite link, shown once. */
export async function invite(clientId: string): Promise<string> {
  const created = await createInvite(await session(), clientId);
  if (!created) notFound();
  revalidatePath("/clients");
  return created.link;
}

export async function revoke(clientId: string): Promise<void> {
  if (!(await revokeAccess(await session(), clientId))) notFound();
  revalidatePath("/clients");
}
