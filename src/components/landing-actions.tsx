"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { useApp } from "./providers";
import { Button } from "./ui/primitives";
import { useToast } from "./ui/toast";
import { errorMessage } from "@/lib/client/api";

export function LandingActions() {
  const { user, ensureSession } = useApp();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (user) {
    return (
      <div className="mt-9 flex justify-center">
        <Link href="/chat" className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand px-6 font-medium text-white shadow-lg shadow-brand/25 hover:bg-brand-strong">
          Open JoeChatbot <ArrowRight className="size-4" />
        </Link>
      </div>
    );
  }
  return (
    <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
      <Link href="/register" className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand px-6 font-medium text-white shadow-lg shadow-brand/25 hover:bg-brand-strong">
        Get started free <ArrowRight className="size-4" />
      </Link>
      <Button
        variant="secondary"
        size="lg"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await ensureSession();
            router.push("/chat");
          } catch (err) {
            toast(errorMessage(err), "error");
            setBusy(false);
          }
        }}
      >
        Try as guest
      </Button>
    </div>
  );
}
