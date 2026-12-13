import type { Metadata } from "next";
import { PreferencesSettings } from "@/components/settings/preferences";

export const metadata: Metadata = { title: "Preferences" };

export default function Page() {
  return <PreferencesSettings />;
}
