import type { Metadata } from "next";
import { MemorySettings } from "@/components/settings/memory";

export const metadata: Metadata = { title: "Memory" };

export default function Page() {
  return <MemorySettings />;
}
