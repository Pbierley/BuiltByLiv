"use client";

import { useEffect } from "react";

export function UploadScreen({ label }: { label: string }) {
  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-background/95 px-6"
      role="status"
      aria-live="polite"
    >
      <div className="grid max-w-sm justify-items-center gap-4 text-center">
        <span
          className="size-10 animate-spin rounded-full border-2 border-primary border-t-transparent"
          aria-hidden
        />
        <p className="font-display text-3xl tracking-tight">{label}</p>
        <p className="text-sm leading-6 text-muted-foreground">
          Stay on this page until the upload finishes.
        </p>
      </div>
    </div>
  );
}
