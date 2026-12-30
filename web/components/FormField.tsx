import type { ComponentProps } from "react";

export const submitClassName =
  "bg-foreground text-background hover:bg-foreground/90 text-small rounded-md px-4 py-2 font-semibold disabled:opacity-60";

interface FormFieldProps extends ComponentProps<"input"> {
  id: string;
  label: string;
  hint?: string;
}

/** A labelled input, with an optional hint under it. */
export function FormField({ id, label, hint, ...input }: FormFieldProps) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-small font-medium">
        {label}
      </label>
      <input
        id={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="border-border bg-background focus:ring-ring w-full rounded-md border px-3 py-2 focus:ring-2 focus:outline-none"
        {...input}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-muted-foreground text-small">
          {hint}
        </p>
      )}
    </div>
  );
}
