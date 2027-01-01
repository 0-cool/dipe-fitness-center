import { toCsv } from "@/lib/csv";
import { dayOfMonth, daysInMonth, isDay, timeOf, type Day } from "@/lib/dates";
import { inWords } from "@/lib/membership";
import { showPhone } from "@/lib/phone";
import { SHIFTS } from "@/lib/shifts";
import { enterAsOwner } from "@/server/auth/session";
import { visitsInMonth } from "@/server/gym/check-ins";
import { listMembers } from "@/server/gym/members";
import { METHODS, paymentsBetween } from "@/server/gym/payments";
import { itemsBetween } from "@/server/gym/sales";

/** The gym's own data, to keep a copy or work on it in Excel. Only for the owner. */
export async function GET(request: Request, { params }: { params: Promise<{ que: string }> }) {
  const { sql, today } = await enterAsOwner();
  const { que } = await params;
  const query = new URL(request.url).searchParams;

  if (que === "clientes") {
    const { rows } = await listMembers(sql, { limit: 100_000 }, today);
    return file(`clientes-${today}`, [
      ["Número", "Nombre", "Teléfono", "Tanda", "Plan", "Vence", "Estado", "Fondo o deuda (RD$)", "Última visita"],
      ...rows.map((m) => [
        m.id, m.name, m.phone && showPhone(m.phone), m.shift && SHIFTS[m.shift], m.plan, m.standing.state === "paid" ? null : m.standing.until, inWords(m.standing), m.balance / 100, m.lastVisit,
      ]),
    ]);
  }

  if (que === "pagos" || que === "ventas") {
    const [from, to] = [query.get("desde"), query.get("hasta")];
    if (!isDay(from) || !isDay(to)) return new Response("Faltan las fechas.", { status: 400 });
    const name = from === to ? `${que}-${from}` : `${que}-${from}-a-${to}`;
    if (que === "ventas")
      return file(name, [
        ["Fecha", "Hora", "Artículo", "Cantidad", "Precio (RD$)", "Total (RD$)", "Forma de pago", "A la cuenta de", "Vendió", "Anulada"],
        ...(await itemsBetween(sql, from, to)).map((i) => [
          i.day, timeOf(i.soldAt), i.name, i.quantity, i.priceCents / 100, (i.quantity * i.priceCents) / 100, i.method && METHODS[i.method], i.member, i.soldBy, i.voidReason,
        ]),
      ]);
    return file(name, [
      ["Recibo", "Fecha", "Número", "Cliente", "Concepto", "Monto (RD$)", "Forma de pago", "Referencia", "Cobró", "Anulado"],
      ...(await paymentsBetween(sql, from, to)).map((p) => [
        // Only payments have a receipt.
        p.kind === "payment" ? p.id : null, p.day, p.memberId, p.member, p.concept, p.amountCents / 100, METHODS[p.method], p.reference, p.receivedBy, p.voided && p.voided.reason,
      ]),
    ]);
  }

  // The same columns as the sheet the gym used before, so going back to it, or bringing it in again, is always possible.
  if (que === "asistencia") {
    const month = `${query.get("mes")}-01`;
    if (!isDay(month)) return new Response("Falta el mes.", { status: 400 });
    const [{ rows }, came] = await Promise.all([listMembers(sql, { limit: 100_000 }, today), visitsInMonth(sql, month)]);
    const visits = new Map(came.map((m) => [m.id, m.days]));
    const days = daysInMonth(month);
    const times = (id: number, day: Day) => visits.get(id)?.filter((n) => n === dayOfMonth(day)).length || null;
    return file(`asistencia-${month.slice(0, 7)}`, [
      ["NO.", "NOMBRE", "TANDA", "M / D", "FECHA DE PAGO", "REFERENCIA", ...days.map(slashed)],
      ...rows.map(({ id, name, shift, standing: { state, until }, balance }) => {
        const monthly = until !== null && state !== "paid";
        return [
          id, name, shift && shift.toUpperCase(), monthly ? "M" : state === "daily" || state === "paid" ? "XDIARIO" : null, monthly ? slashed(until) : null, balance / 100 || null,
          ...days.map((day) => times(id, day)),
        ];
      }),
    ]);
  }

  return new Response("No existe.", { status: 404 });
}

/** "31/12/2026", which Excel here takes for a date. */
const slashed = (day: Day) => day.split("-").reverse().join("/");

const file = (name: string, rows: Parameters<typeof toCsv>[0]) =>
  new Response(toCsv(rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"`, "Cache-Control": "private, no-store" },
  });
