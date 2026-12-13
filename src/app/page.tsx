import Link from "next/link";
import { ArrowRight, KeyRound, Layers, Lock, MessagesSquare, Repeat2, Sparkles, BarChart3, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/ui/primitives";
import { LandingActions } from "@/components/landing-actions";

const features = [
  { icon: Layers, title: "Three providers, one app", body: "OpenAI GPT, Anthropic Claude and Google Gemini side by side. Connect one or all of them with your own keys." },
  { icon: Repeat2, title: "Switch models mid-chat", body: "Change provider or model at any point. The full conversation context carries over, and every reply is labelled with its model." },
  { icon: Lock, title: "Keys encrypted at rest", body: "API keys are validated with the provider, encrypted with AES-256-GCM and only ever decrypted on the server." },
  { icon: MessagesSquare, title: "Real-time streaming", body: "Token-by-token responses with stop, regenerate, edit and resend, Markdown and syntax-highlighted code." },
  { icon: Sparkles, title: "Memory you control", body: "Save facts the assistant should remember, toggle them off, or turn memory off entirely." },
  { icon: BarChart3, title: "Usage and cost insight", body: "Requests, tokens and estimated spend by provider and model, clearly separated from real provider billing." },
];

export default function Home() {
  return (
    <div className="min-h-dvh overflow-x-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[620px] bg-[radial-gradient(60%_60%_at_50%_0%,color-mix(in_srgb,var(--brand)_18%,transparent),transparent)]" />
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <nav className="flex items-center gap-2 text-sm">
          <Link href="/login" className="rounded-lg px-3 py-2 text-muted hover:text-text">
            Sign in
          </Link>
          <Link href="/register" className="rounded-xl bg-brand px-4 py-2 font-medium text-white shadow-sm shadow-brand/25 hover:bg-brand-strong">
            Create account
          </Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-4xl px-5 pt-14 pb-16 text-center sm:pt-24">
          <span className="inline-flex animate-fade-in items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted">
            <ShieldCheck className="size-3.5 text-brand" /> Bring your own keys · encrypted · server-side only
          </span>
          <h1 className="mt-6 animate-slide-up text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
            One app. <span className="bg-gradient-to-r from-brand to-[#5aa2ff] bg-clip-text text-transparent">Every AI model.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl animate-slide-up text-lg text-muted text-pretty">
            JoeChatbot brings GPT, Claude and Gemini into a single, polished chat experience. Switch models without losing context, keep your
            history across devices, and stay in control of your credentials.
          </p>
          <LandingActions />
        </section>

        <section className="mx-auto max-w-5xl px-5 pb-10">
          <div className="animate-slide-up rounded-3xl border border-border bg-surface p-3 shadow-2xl shadow-brand/10">
            <div className="rounded-2xl bg-surface-2 p-5 sm:p-8">
              <div className="ml-auto w-fit max-w-[80%] rounded-2xl rounded-br-md bg-brand px-4 py-2.5 text-sm text-white">
                Compare these two approaches and pick one for a small team.
              </div>
              <div className="mt-4 max-w-[88%] rounded-2xl rounded-bl-md border border-border bg-surface px-4 py-3 text-sm">
                <div className="mb-1.5 flex items-center gap-2 text-[11px] text-muted">
                  <span className="rounded-full bg-brand-soft px-2 py-0.5 font-medium text-brand">Claude Sonnet</span> streamed reply
                </div>
                For a team of five, the second approach wins: fewer moving parts, one deploy target, and the trade-offs only matter at scale…
              </div>
              <div className="mx-auto mt-4 flex w-fit items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-[11px] text-muted">
                <Repeat2 className="size-3" /> Switched to Gemini · context preserved
              </div>
              <div className="mt-4 max-w-[88%] rounded-2xl rounded-bl-md border border-border bg-surface px-4 py-3 text-sm">
                <div className="mb-1.5 flex items-center gap-2 text-[11px] text-muted">
                  <span className="rounded-full bg-brand-soft px-2 py-0.5 font-medium text-brand">Gemini Flash</span> second opinion
                </div>
                Agreed on the recommendation. One risk worth adding to the earlier answer is…
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">Built like a product, not a demo</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <div key={f.title} className="group rounded-2xl border border-border bg-surface p-6 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-brand/5">
                <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand transition group-hover:scale-105">
                  <f.icon className="size-5" />
                </span>
                <h3 className="mt-4 font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-sm text-muted">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-4xl px-5 pb-20">
          <div className="rounded-3xl bg-gradient-to-br from-brand to-[#3d7bff] p-8 text-white sm:p-12">
            <KeyRound className="size-8 opacity-90" />
            <h2 className="mt-4 text-2xl font-semibold sm:text-3xl">New to API keys?</h2>
            <p className="mt-2 max-w-xl text-white/85">
              The guided setup explains what an API key is, where to create one for each provider, and how billing works. It takes about two minutes.
            </p>
            <Link href="/settings/providers" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 font-medium text-brand hover:bg-white/90">
              Open guided setup <ArrowRight className="size-4" />
            </Link>
          </div>
        </section>
      </main>
      <footer className="border-t border-border py-8 text-center text-sm text-muted">
        © {new Date().getFullYear()} John Joel Mota · <Link className="hover:text-text" href="/privacy">Privacy & security</Link>
      </footer>
    </div>
  );
}
