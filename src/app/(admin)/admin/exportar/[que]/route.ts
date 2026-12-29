import { toCsv } from "@/lib/csv";
import { isDay } from "@/lib/dates";
import { inWords } from "@/lib/membership";
import { showPhone } from "@/lib/phone";
import { enterAsOwner } from "@/server/auth/session";
import { listMembers } from "@/server/gym/members";
import { METHODS, paymentsBetween } from "@/server/gym/payments";

/** The gym's own data, to keep a copy or work on it in Excel. Only for the owner. */
export async function GET(request: Request, { params }: { params: Promise<{ que: string }> }) {
  const { sql, today } = await enterAsOwner();
  const { que } = await params;

  if (que === "clientes") {
    const { rows } = await listMembers(sql, { limit: 100_000 }, today);
    return file(`clientes-${today}`, [
      ["Número", "Nombre", "Teléfono", "Plan", "Vence", "Estado", "Debe (RD$)", "Última visita"],
      ...rows.map((m) => [m.id, m.name, m.phone && showPhone(m.phone), m.plan, m.standing.until, inWords(m.standing), m.owed / 100, m.lastVisit]),
    ]);
  }

  if (que === "pagos") {
    const query = new URL(request.url).searchParams;
    const [from, to] = [query.get("desde"), query.get("hasta")];
    if (!isDay(from) || !isDay(to)) return new Response("Faltan las fechas.", { status: 400 });
    const payments = await paymentsBetween(sql, from, to);
    return file(from === to ? `pagos-${from}` : `pagos-${from}-a-${to}`, [
      ["Recibo", "Fecha", "Número", "Cliente", "Plan", "Monto (RD$)", "Forma de pago", "Referencia", "Cobró", "Anulado"],
      ...payments.map((p) => [p.id, p.day, p.memberId, p.member, p.plan, p.amountCents / 100, METHODS[p.method], p.reference, p.receivedBy, p.voided && p.voided.reason]),
    ]);
  }

  return new Response("No existe.", { status: 404 });
}

const file = (name: string, rows: Parameters<typeof toCsv>[0]) =>
  new Response(toCsv(rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"`, "Cache-Control": "private, no-store" },
  });
