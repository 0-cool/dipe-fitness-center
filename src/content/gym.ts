/**
 * Facts about the gym, in one place, for the public site and the admin.
 *
 * Source: the gym's Instagram profile and Google Maps listing, December 2026.
 */
export const GYM = {
  name: "DIPE Fitness Center",
  city: "Santo Domingo",
  country: "República Dominicana",
  street: "Av. República de Colombia",
  postalCode: "10505",
  coordinates: { latitude: 18.5077161, longitude: -69.9602812 },
  mapsUrl: "https://maps.app.goo.gl/eQ5xYany73eGhSWj8",
  /** International format, digits only. Used for calls and WhatsApp. */
  phone: "18299093106",
  phoneLabel: "829-909-3106",
  instagram: "dipefitnesscenter",
  /** 24-hour times, local to Santo Domingo. */
  hours: [
    { label: "Lunes a viernes", days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], open: [["05:00", "12:00"], ["15:00", "21:00"]] },
    { label: "Sábado", days: ["Saturday"], open: [["07:00", "12:00"]] },
    { label: "Domingo", days: ["Sunday"], open: [] },
  ],
  /**
   * What the site calls each price. The amounts come from the plans in the
   * admin (src/server/gym/prices.ts); these are for when it cannot ask.
   */
  prices: [
    { kind: "joining", name: "Inscripción", pesos: 1100 },
    { kind: "month", name: "Mensualidad", pesos: 950 },
    { kind: "day", name: "Pago por día", pesos: 100 },
  ],
} as const;

export const instagramUrl = `https://www.instagram.com/${GYM.instagram}/`;

export const whatsappUrl = (message: string) => `https://wa.me/${GYM.phone}?text=${encodeURIComponent(message)}`;

/** "15:00" → "3:00 p.m." */
export function clock(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "a.m." : "p.m."}`;
}
