import type { Metadata } from "next";
import { ProvidersSettings } from "@/components/settings/providers";

export const metadata: Metadata = { title: "Providers" };

export default function Page() {
  return <ProvidersSettings />;
}
