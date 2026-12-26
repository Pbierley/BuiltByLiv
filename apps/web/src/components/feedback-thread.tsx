"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { sendMessage } from "@/lib/actions";

export function FeedbackThread({
  userId,
  messages,
}: {
  userId: string;
  messages: { id: string; from: "liv" | "client"; at: string; body: string }[];
}) {
  const router = useRouter();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  return (
    <div className="grid max-w-2xl gap-6">
      <div>
        <p className="text-xs uppercase tracking-[0.16em] text-primary">Liv</p>
        <h1 className="mt-2 font-display text-4xl tracking-tight">Feedback</h1>
        <p className="mt-2 max-w-xl text-muted-foreground">
          Liv can see the workouts you finish and reply here. Weigh-ins stay
          private. A reply is not emailed.
        </p>
      </div>

      {messages.length ? (
        <ol className="grid gap-3">
          {messages.map((message) => (
            <li
              key={message.id}
              className="border border-border bg-card px-4 py-3 text-sm leading-6"
            >
              <p className="mb-1 text-xs text-muted-foreground">
                {message.from === "liv" ? "Liv" : "You"} · {message.at}
              </p>
              {message.body}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">
          Feedback from Liv will show up here. You can write to her below.
        </p>
      )}

      <div className="grid gap-3">
        <Textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="Write to Liv"
          aria-label="Message to Liv"
        />
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <Button
          type="button"
          className="h-11 w-fit"
          onClick={async () => {
            const result = await sendMessage(userId, draft);
            if (result.error) {
              setError(result.error);
              return;
            }
            setDraft("");
            setError("");
            router.refresh();
          }}
        >
          Send
        </Button>
      </div>
    </div>
  );
}
