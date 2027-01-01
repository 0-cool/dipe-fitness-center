import { inWords, mayTrain } from "@/lib/membership";
import { toneOf, type Tone } from "@/admin/tone";
import { enter } from "@/server/auth/session";
import { listMembers } from "@/server/gym/members";

/** `ready` may walk in. The rest have to pay or renew first. */
export type Found = { id: number; name: string; standing: string; tone: Tone; ready: boolean; /** What they have in their account, in centavos. */ balance: number };

/** Finds clients while the front desk types. */
export async function GET(request: Request) {
  const { sql, today } = await enter();
  const text = new URL(request.url).searchParams.get("q")?.trim().slice(0, 80) ?? "";
  if (!text) return Response.json([]);
  const { rows } = await listMembers(sql, { text, limit: 8 }, today);
  const found: Found[] = rows.map(({ id, name, standing, balance }) => ({ id, name, standing: inWords(standing), tone: toneOf(standing.state), ready: mayTrain(standing), balance }));
  return Response.json(found, { headers: { "Cache-Control": "private, no-store" } });
}
