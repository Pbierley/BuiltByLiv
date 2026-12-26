"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import type { LivNotice } from "@/lib/queries";

const readEvent = "bbl-liv-read";

function readKey(userId: string) {
  return `bbl-liv-read:${userId}`;
}

function subscribe(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(readEvent, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(readEvent, onStoreChange);
  };
}

export function markLivMessageRead(userId: string, messageId: string) {
  window.localStorage.setItem(readKey(userId), messageId);
  window.dispatchEvent(new Event(readEvent));
}

export function useUnreadLivMessage(userId: string, message: LivNotice | null) {
  const seen = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(readKey(userId)) ?? "",
    () => null,
  );
  if (seen === null || !message || seen === message.id) return null;
  return message;
}

export function MessageNotice({
  userId,
  message,
}: {
  userId: string;
  message: LivNotice | null;
}) {
  const unread = useUnreadLivMessage(userId, message);
  if (!unread) return null;

  return (
    <Link
      href="/app/feedback"
      className="mb-6 grid gap-1 border border-primary bg-card px-4 py-3"
    >
      <p className="text-xs uppercase tracking-[0.16em] text-primary">New message from Liv</p>
      <p className="line-clamp-2 text-sm leading-6">{unread.body}</p>
      <p className="text-sm text-primary">Open Feedback to read it</p>
    </Link>
  );
}

export function MarkLivRead({
  userId,
  messageId,
}: {
  userId: string;
  messageId: string | null;
}) {
  useEffect(() => {
    if (!messageId) return;
    markLivMessageRead(userId, messageId);
  }, [userId, messageId]);
  return null;
}
