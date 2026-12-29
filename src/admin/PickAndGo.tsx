"use client";

import type { ComponentProps } from "react";

/** A choice that takes effect at once. Without scripts, the form's own button does it. */
export const PickAndGo = (select: ComponentProps<"select">) => <select {...select} onChange={(event) => event.currentTarget.form?.requestSubmit()} />;
