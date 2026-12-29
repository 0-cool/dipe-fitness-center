/**
 * Phones are kept as WhatsApp wants them: digits with the country code. A plain
 * ten-digit number is Dominican (or North American), so it gets a 1.
 */
export function toPhone(text: string): string | null {
  const digits = text.replace(/\D/g, "");
  if (text.trim().startsWith("+")) return digits.length >= 8 && digits.length <= 15 ? digits : null;
  if (digits.length === 10) return `1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return digits;
  return null;
}

/** "829-909-3106", or "+34 612345678" from abroad. */
export const showPhone = (phone: string) =>
  phone.length === 11 && phone.startsWith("1")
    ? `${phone.slice(1, 4)}-${phone.slice(4, 7)}-${phone.slice(7)}`
    : `+${phone}`;

export const whatsappLink = (phone: string, message: string) => `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
