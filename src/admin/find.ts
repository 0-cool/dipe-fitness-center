import type { Found } from "@/app/(admin)/admin/buscar/route";

/** Clients who match what is being typed. Null when the session has ended, and the page goes to sign in. */
export async function findClients(text: string): Promise<Found[] | null> {
  const response = await fetch(`/admin/buscar?q=${encodeURIComponent(text)}`);
  // The server answered with the sign-in page.
  if (response.redirected) {
    location.reload();
    return null;
  }
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as Found[];
}
