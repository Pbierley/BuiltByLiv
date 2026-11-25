"use client";

import { useState } from "react";
import { cn } from "cn";

export function SexToggle({
  initial = "",
  name = "sex",
}: {
  initial?: "female" | "male" | "";
  name?: string;
}) {
  const [sex, setSex] = useState<"female" | "male" | "">(initial);

  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Sex">
      <input type="hidden" name={name} value={sex} />
      {(
        [
          ["female", "Female"],
          ["male", "Male"],
        ] as const
      ).map(([value, label]) => {
        const selected = sex === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => setSex(value)}
            className={cn(
              "h-11 border text-sm",
              selected
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card text-foreground hover:bg-secondary",
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
