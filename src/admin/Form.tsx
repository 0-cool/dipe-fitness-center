"use client";

import { createContext, startTransition, use, useActionState, useEffect, useId, useRef, type ComponentProps, type FormEvent, type ReactNode } from "react";
import type { Reply } from "@/server/auth/session";
import { attempt } from "./attempt";

export type Action = (previous: Reply, form: FormData) => Promise<Reply>;

const State = createContext<{ reply: Reply; pending: boolean }>({ reply: null, pending: false });

/**
 * A form that keeps what was typed when something is wrong, points at the field
 * to fix, and says so when it is saved. `clear` empties it then, for adding one
 * thing after another; `once` leaves only what was said, when there is no more to do.
 */
export function Form({ action, className = "form", clear = false, once = false, children }: { action: Action; className?: string; clear?: boolean; once?: boolean; children: ReactNode }) {
  const [reply, send, pending] = useActionState<Reply, FormData>((previous, form) => attempt(() => action(previous, form)), null);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!reply) return;
    if ("ok" in reply) {
      if (clear) form.current?.reset();
    } else if (reply.field) {
      const field = form.current?.elements.namedItem(reply.field);
      if (field instanceof HTMLElement) field.focus();
    }
  }, [reply, clear]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    // Sending it ourselves keeps React from emptying the fields afterwards.
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    startTransition(() => send(data));
  };

  if (once && reply && "ok" in reply) return <p className="done">{reply.ok}</p>;
  return (
    <State value={{ reply, pending }}>
      <form ref={form} className={className} action={send} onSubmit={submit}>
        {children}
      </form>
    </State>
  );
}

/** The button that sends the form, with what came back next to it. */
export function Submit({ children, busy = "Guardando…", className = "btn", more }: { children: ReactNode; busy?: string; className?: string; more?: ReactNode }) {
  const { reply, pending } = use(State);
  const error = reply && "error" in reply && !reply.field ? reply.error : null;
  return (
    <div>
      <div role="status" aria-live="polite">
        {error && (
          <p className="wrong" style={{ marginBottom: 14 }}>
            {error}
          </p>
        )}
        {!pending && reply && "ok" in reply && reply.ok && (
          <p className="done" style={{ marginBottom: 14 }}>
            {reply.ok}
          </p>
        )}
      </div>
      <div className="group">
        {reply && "error" in reply && reply.confirm ? (
          <button className={className} name="confirm" value="1" disabled={pending}>
            {pending ? busy : reply.confirm}
          </button>
        ) : (
          <button className={className} disabled={pending}>
            {pending ? busy : children}
          </button>
        )}
        {more}
      </div>
    </div>
  );
}

function useField(name: string, hint?: string) {
  const { reply } = use(State);
  const id = useId();
  const error = reply && "error" in reply && reply.field === name ? reply.error : null;
  const notes = (
    <>
      {hint && (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="wrong" role="alert">
          {error}
        </p>
      )}
    </>
  );
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return { control: { id, name, "aria-invalid": error ? true : undefined, "aria-describedby": described }, notes };
}

type Labelled = { label: ReactNode; name: string; hint?: string };

export function Field({ label, name, hint, ...input }: Labelled & Omit<ComponentProps<"input">, "name">) {
  const { control, notes } = useField(name, hint);
  return (
    <div className="field">
      <label htmlFor={control.id}>{label}</label>
      <input {...input} {...control} />
      {notes}
    </div>
  );
}

export function Area({ label, name, hint, ...area }: Labelled & Omit<ComponentProps<"textarea">, "name">) {
  const { control, notes } = useField(name, hint);
  return (
    <div className="field">
      <label htmlFor={control.id}>{label}</label>
      <textarea {...area} {...control} />
      {notes}
    </div>
  );
}

export function Check({ label, name, hint, ...input }: Labelled & Omit<ComponentProps<"input">, "name" | "type">) {
  const { control, notes } = useField(name, hint);
  return (
    <div className="check">
      <input type="checkbox" {...input} {...control} />
      <label htmlFor={control.id}>{label}</label>
      {notes}
    </div>
  );
}

export type Option = { value: string; label: string; detail?: string };

export function Select({ label, name, hint, options, ...select }: Labelled & { options: Option[] } & Omit<ComponentProps<"select">, "name">) {
  const { control, notes } = useField(name, hint);
  return (
    <div className="field">
      <label htmlFor={control.id}>{label}</label>
      <select {...select} {...control}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {notes}
    </div>
  );
}

type ChoiceProps = Labelled & { options: Option[]; value?: string; defaultValue?: string; onPick?: (value: string) => void; width?: string; required?: boolean };

/** One choice among a few, all in sight. */
export function Choices({ label, name, options, value, defaultValue, onPick, width, required = true }: ChoiceProps) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="choices" style={width ? ({ "--choice": width } as React.CSSProperties) : undefined}>
        {options.map((option) => (
          <label key={option.value}>
            <input
              type="radio"
              name={name}
              value={option.value}
              required={required}
              {...(onPick ? { checked: value === option.value, onChange: () => onPick(option.value) } : { defaultChecked: defaultValue === option.value })}
            />
            <span>{option.label}</span>
            {option.detail && <small className="number">{option.detail}</small>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
