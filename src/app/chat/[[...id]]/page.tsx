import type { Metadata } from "next";
import { ChatApp } from "@/components/chat/chat-app";

export const metadata: Metadata = { title: "Chat" };

export default async function ChatPage({ params }: { params: Promise<{ id?: string[] }> }) {
  const { id } = await params;
  const first = id?.[0] ?? null;
  const initialId = first && /^[0-9a-f-]{36}$/i.test(first) ? first : null;
  return <ChatApp initialId={initialId} />;
}
