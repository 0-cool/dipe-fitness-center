/** Messages the gym sends by WhatsApp. The owner can rewrite each one. */
export const KINDS = {
  soon: { name: "Vence pronto", when: "Días antes del vencimiento" },
  today: { name: "Vence hoy", when: "El mismo día" },
  expired: { name: "Vencida", when: "Después del vencimiento" },
  receipt: { name: "Recibo de la mensualidad", when: "Al cobrarla" },
  deposit: { name: "Dinero para su cuenta", when: "Al recibir dinero sin vender nada" },
  welcome: { name: "Bienvenida", when: "Al inscribir a alguien" },
} as const;

export type Kind = keyof typeof KINDS;
export const isKind = (value: unknown): value is Kind => typeof value === "string" && Object.hasOwn(KINDS, value);

export const DEFAULT_TEMPLATES: Record<Kind, string> = {
  soon: "Hola, {nombre}. Tu mensualidad en DIPE vence el {fecha} ({cuando}). Puedes renovarla en recepción o responder a este mensaje.",
  today: "Hola, {nombre}. Tu mensualidad en DIPE vence hoy. Renuévala en recepción y sigue entrenando sin pausa.",
  expired: "Hola, {nombre}. Tu mensualidad en DIPE venció el {fecha}. Te esperamos para retomar: escríbenos y te ayudamos a renovarla.",
  receipt: "Hola, {nombre}. Recibimos tu pago de {monto}: {plan}. Estás al día hasta el {fecha}. Gracias por entrenar en DIPE.",
  deposit: "Hola, {nombre}. Recibimos {monto}. Tu cuenta en DIPE: {saldo}.",
  welcome: "Hola, {nombre}. Te damos la bienvenida a DIPE Fitness Center. Tu número de cliente es el {numero}: dilo en recepción al llegar.",
};

/** What each blank stands for, as shown to whoever writes the messages. */
export const BLANKS = {
  nombre: "Primer nombre",
  numero: "Número de cliente",
  plan: "Plan",
  fecha: "Día en que vence",
  cuando: "Cuánto falta: hoy, mañana, en 3 días",
  monto: "Monto pagado",
  saldo: "Cómo queda su cuenta: RD$160 a favor, al corriente",
} as const;

export type Blanks = Partial<Record<keyof typeof BLANKS, string>>;

/** Fills in the blanks. One nobody filled is left out rather than sent as {fecha}. */
export const fill = (template: string, blanks: Blanks) =>
  template
    .replace(/\{(\w+)\}/g, (_, name: string) => (Object.hasOwn(blanks, name) && blanks[name as keyof Blanks]) || "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ ([.,;)])/g, "$1")
    .trim();

/** Blanks that do not exist, so a typo is caught before a client reads it. */
export const unknownBlanks = (template: string) =>
  [...template.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]).filter((name) => !Object.hasOwn(BLANKS, name));

export const firstName = (name: string) => name.trim().split(/\s+/)[0];

/** "hoy", "mañana", "en 3 días" */
export const whenInWords = (days: number) => (days === 0 ? "hoy" : days === 1 ? "mañana" : `en ${days} días`);
