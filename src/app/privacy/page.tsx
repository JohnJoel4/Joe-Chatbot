import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Privacy & security" };

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-12">
      <Link href="/"><Logo /></Link>
      <h1 className="mt-10 text-3xl font-semibold tracking-tight">Privacy & security</h1>
      <div className="prose-chat mt-6 text-muted">
        <p>JoeChatbot is a bring-your-own-key application. This page explains, in plain language, how your data is handled.</p>
        <h2 className="text-text">API keys</h2>
        <ul>
          <li>Keys are validated with the provider, then encrypted with AES-256-GCM before being stored. Each ciphertext is bound to your account and the provider.</li>
          <li>Keys are decrypted only on the server, only to make your requests, and are never returned to the browser, written to logs or included in exports.</li>
          <li>You can replace or delete a key at any time; deletion is immediate.</li>
        </ul>
        <h2 className="text-text">Conversations</h2>
        <ul>
          <li>Messages are stored so you can continue conversations later. Only you can access them; administrators see aggregate counts, never message content.</li>
          <li>When you send a message, the conversation is forwarded to the provider you selected and is subject to that provider&apos;s data policy.</li>
          <li>You can export or delete any conversation, export all of your data, or delete your account and everything associated with it.</li>
        </ul>
        <h2 className="text-text">Guests</h2>
        <p>Guest sessions are tied to a browser cookie. Guest data is deleted after 30 days of inactivity.</p>
        <h2 className="text-text">Costs</h2>
        <p>Usage costs shown in the app are estimates based on published list prices. Your provider&apos;s invoice is the authoritative amount.</p>
      </div>
    </div>
  );
}
