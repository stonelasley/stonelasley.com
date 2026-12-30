"use client";

import { useState, type ComponentProps } from "react";
import { FormField } from "@/components/FormField";

/** A password input with a button to show what's typed. Say which kind with `autoComplete`, for password managers. */
export function PasswordField(props: Omit<ComponentProps<typeof FormField>, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <div className="space-y-2">
      <FormField
        {...props}
        type={shown ? "text" : "password"}
        autoCapitalize="none"
        spellCheck={false}
      />
      <button
        type="button"
        aria-controls={props.id}
        onClick={() => setShown(!shown)}
        className="text-small underline"
      >
        {shown ? "Hide" : "Show"} password
      </button>
    </div>
  );
}
