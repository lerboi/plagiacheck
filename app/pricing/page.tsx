"use client"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { Nav } from "@/components/nav"
import { Button } from "@/components/ui/button"
import { Check, Sparkles, Zap, Gift, Lock, RotateCcw, Layers, CalendarX } from 'lucide-react'
import type { User } from "@supabase/auth-helpers-nextjs"
import { useState, useEffect } from "react"
import { loadStripe } from "@stripe/stripe-js"
import { CustomPlanSlider } from "@/components/PricingPage/CustomPlanSlider"
import { FAQ, type FAQItem } from "@/components/FAQ"
import { PrivacyBand } from "@/components/home/HomeSections"
import { Eyebrow, HeroBackdrop } from "@/components/marketing/primitives"
import { TokenPrimer } from "@/components/marketing/TokenPrimer"
import { TOOL_CATEGORIES, TOOL_COUNT } from "@/lib/tools-catalog"
import { cn } from "@/lib/utils"

/* Answers kept from the previous pricing page, plus token questions grounded
   in lib/server-tokens.ts. */
const PRICING_FAQ: FAQItem[] = [
  {
    question: "Can I change plans anytime?",
    answer: "Yes, you can upgrade or downgrade your plan at any time. Changes take effect immediately.",
  },
  {
    question: "What's the difference between text and image tokens?",
    answer:
      "Text tokens power the writing and voice tools and cost roughly one token per six characters you submit. Image tokens power Image to Text (1 per image) and the chart, infographic and thumbnail generators (2 per generation). Word Counter and Text to Speech are free.",
  },
  {
    question: "What happens if a tool fails mid-run?",
    answer:
      "Tokens are deducted when a run starts and returned automatically if it fails on our side, so you only pay for results you actually get.",
  },
  {
    question: "Is my content secure?",
    answer:
      "Yes. Your content is sent over HTTPS, and only a short preview of each run is saved to your private history so you can revisit results. Your documents are never shared or used to train models.",
  },
  {
    question: "Do you offer refunds?",
    answer: "Yes, we offer a 30-day money-back guarantee for all paid plans.",
  },
  {
    question: "How does plagiarism detection work?",
    answer:
      "We use a language model to flag passages that read like common patterns and surface similarity signals worth a closer look. It is a writing aid, not a verdict.",
  },
  {
    question: "How accurate is AI detection?",
    answer:
      "AI detection is an estimate based on writing style. Treat the score as a signal worth investigating, not a definitive label.",
  },
  {
    question: "Do you support team accounts?",
    answer: "Yes, our Premium plan includes team collaboration tools and user management.",
  },
]

const ASSURANCES = [
  { icon: Lock, label: "Secure checkout with Stripe" },
  { icon: CalendarX, label: "Cancel anytime" },
  { icon: Layers, label: `All ${TOOL_COUNT} tools on every plan` },
  { icon: RotateCcw, label: "Failed runs refunded automatically" },
]

const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!)

export default function Pricing() {
  const router = useRouter()
  const supabase = createClientComponentClient()
  const [user, setUser] = useState<User | null>(null)

  useEffect(() => {
    const checkSession = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      setUser(session?.user || null)
    }

    checkSession()

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null)
    })

    return () => {
      authListener.subscription.unsubscribe()
    }
  }, [supabase.auth])

  const plans = [
    {
      name: "Free",
      description: "Perfect for students",
      price: "$0",
      period: "forever",
      features: [
        "Write without mistakes", 
        "See your writing tone", 
        "1,000 free tokens",
        "Basic plagiarism detection",
      ],
      button: {
        text: user ? "Included free" : "Get Started Free",
        variant: "outline" as const,
      },
      priceId: null,
      icon: null,
    },
    {
      name: "Plus",
      description: "For individuals & small teams",
      price: "$9.99",
      period: "per month",
      yearlyPrice: "$119",
      features: [
        "Everything in Free", 
        "100,000 words monthly",
        "Advanced plagiarism detection",
        "Detailed similarity reports",
        "Citation assistance",
        "Priority support"
      ],
      button: {
        text: "Start Plus Plan",
        variant: "default" as const,
      },
      popular: true,
      priceId: "price_1QrlQ3AJsVayTGRcMsOQu8Gy",
      icon: Sparkles,
      savings: "Save $20/year",
    },
    {
      name: "Premium",
      description: "For organizations & power users",
      price: "$29.99",
      period: "per month",
      yearlyPrice: "$239",
      features: [
        "Everything in Plus", 
        "1,000,000 words monthly",
        "Team collaboration tools",
        "API access",
        "Custom integrations",
        "Dedicated account manager",
        "Advanced analytics"
      ],
      button: {
        text: "Go Premium",
        variant: "outline" as const,
      },
      priceId: "price_1S4ntlAJsVayTGRcEL6YUGdf",
      icon: Zap,
      savings: "Save $40/year",
    },
  ]

  const handleGetStarted = (planName: string, priceId: string | null) => {
    if (!user) {
      router.push("/signin?tab=register")
      return
    }

    if (!priceId) {
      // Free plan: logged-in users are already on it (or above) — nothing to do.
      return
    }

    window.location.href = `/api/create-checkout-session?priceId=${priceId}&planName=${planName}`
  }

  return (
    <div className="min-h-screen bg-background">
      <Nav />

      {/* Hero + plans */}
      <section className="relative -mt-14 overflow-hidden pt-14">
        <HeroBackdrop intensity="subtle" />
        <div className="relative mx-auto w-full max-w-6xl px-4 pb-16 pt-14 sm:px-6 md:pt-20 lg:px-8">
          <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-background/60 px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm backdrop-blur">
              <Sparkles className="h-3.5 w-3.5 text-brand" />
              Plain pricing — cancel anytime
            </span>
            <h1 className="mt-6 text-[40px] font-semibold leading-[1.02] tracking-[-0.04em] sm:text-6xl md:text-[68px]">
              Start free.{" "}
              <span className="font-accent font-normal italic tracking-[-0.02em] text-gradient-brand">Scale when you write more.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg">
              Every plan unlocks all {TOOL_COUNT} tools and PlagiaAI. Begin with 1,000 free tokens, then subscribe or
              top up only when you need more.
            </p>
          </div>

          {/* Plan cards */}
          <div className="mt-14 grid items-stretch gap-4 md:mt-16 lg:grid-cols-3 lg:gap-5">
            {plans.map((plan) => {
              const IconComponent = plan.icon ?? Gift
              return (
                <div
                  key={plan.name}
                  className={cn(
                    "relative flex flex-col overflow-hidden rounded-3xl p-7 md:p-8",
                    plan.popular
                      ? "ring-gradient bg-card shadow-[0_40px_90px_-45px_hsl(var(--brand)/0.65)] lg:-my-4 lg:py-11"
                      : "border border-border bg-card/70 backdrop-blur",
                  )}
                >
                  {plan.popular && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-brand/25 blur-3xl"
                    />
                  )}

                  <div className="relative flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span
                        className={cn(
                          "inline-flex h-10 w-10 items-center justify-center rounded-xl border",
                          plan.popular ? "border-brand/30 bg-brand/15" : "border-border bg-muted/60",
                        )}
                      >
                        <IconComponent className={cn("h-[18px] w-[18px]", plan.popular ? "text-brand" : "text-foreground/70")} />
                      </span>
                      <div>
                        <h2 className="text-lg font-semibold tracking-tight">{plan.name}</h2>
                        <p className="text-[13px] text-muted-foreground">{plan.description}</p>
                      </div>
                    </div>
                    {plan.popular && (
                      <span className="shrink-0 rounded-full bg-brand px-2.5 py-1 text-[11px] font-semibold text-brand-foreground shadow-brand-glow">
                        Most popular
                      </span>
                    )}
                  </div>

                  <div className="relative mt-8">
                    <div className="flex items-baseline gap-2">
                      <span className="text-5xl font-semibold tracking-[-0.04em] tabular-nums">{plan.price}</span>
                      <span className="text-sm text-muted-foreground">/ {plan.period}</span>
                    </div>
                    <div className="mt-2 flex min-h-[26px] flex-wrap items-center gap-2">
                      {plan.yearlyPrice ? (
                        <>
                          <span className="text-[13px] text-muted-foreground">{plan.yearlyPrice} when billed yearly</span>
                          {plan.savings && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              <Check className="h-3 w-3" />
                              {plan.savings}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-[13px] text-muted-foreground">No credit card needed</span>
                      )}
                    </div>
                  </div>

                  <Button
                    className={cn(
                      "relative mt-7 h-11 w-full rounded-full text-[15px] font-semibold",
                      plan.button.variant === "default"
                        ? "bg-brand text-brand-foreground shadow-brand-glow hover:bg-brand/90"
                        : "border-border bg-background/60 hover:border-foreground/25 hover:bg-accent",
                    )}
                    variant={plan.button.variant}
                    size="lg"
                    onClick={() => handleGetStarted(plan.name, plan.priceId)}
                    disabled={plan.name === "Free" && user ? true : false}
                  >
                    {plan.button.text}
                  </Button>

                  <div className="relative mt-8 border-t border-border/70 pt-6">
                    <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                      What&apos;s included
                    </p>
                    <ul className="mt-4 space-y-3">
                      {plan.features.map((feature) => (
                        <li key={feature} className="flex items-start gap-3">
                          <span
                            className={cn(
                              "mt-0.5 inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full",
                              plan.popular ? "bg-brand/15 text-brand" : "bg-muted text-foreground/70",
                            )}
                          >
                            <Check className="h-3 w-3" strokeWidth={2.5} />
                          </span>
                          <span className="text-sm leading-relaxed text-foreground/85">{feature}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Assurances */}
          <ul className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 md:mt-12">
            {ASSURANCES.map(({ icon: Icon, label }) => (
              <li key={label} className="inline-flex items-center gap-2 text-[13px] text-muted-foreground">
                <Icon className="h-4 w-4 text-foreground/60" />
                {label}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* One-time top-ups */}
      <section id="top-up" className="scroll-mt-20 border-t border-border/60 py-16 md:py-24">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-14 lg:px-8">
          <div>
            <Eyebrow>One-time top-ups</Eyebrow>
            <h2 className="mt-4 text-3xl font-semibold leading-[1.05] tracking-[-0.035em] sm:text-4xl md:text-[44px]">
              Rather not subscribe? <span className="font-accent font-normal italic">Top up.</span>
            </h2>
            <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">
              Pick exactly how many tokens you want and pay once. Good for a single big assignment, a busy month, or a
              batch of charts and thumbnails.
            </p>
            <dl className="mt-8 grid max-w-md grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border">
              <div className="bg-card/80 p-4">
                <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Word tokens</dt>
                <dd className="mt-1.5 text-[13px] leading-relaxed text-foreground/85">
                  Writing &amp; voice tools · ~1 per 6 characters
                </dd>
              </div>
              <div className="bg-card/80 p-4">
                <dt className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Image tokens</dt>
                <dd className="mt-1.5 text-[13px] leading-relaxed text-foreground/85">
                  1 per image to text · 2 per visual
                </dd>
              </div>
            </dl>
          </div>
          <CustomPlanSlider user={user} />
        </div>
      </section>

      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <TokenPrimer showPricingLink={false} className="border-t border-border/60 pt-16 md:pt-24" />

        {/* Every tool, every plan */}
        <section aria-labelledby="included-tools" className="py-16 md:py-24">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <Eyebrow>Included on every plan</Eyebrow>
              <h2 id="included-tools" className="mt-4 text-2xl font-semibold tracking-[-0.03em] md:text-[34px]">
                All {TOOL_COUNT} tools. <span className="font-accent font-normal italic">No add-ons.</span>
              </h2>
            </div>
            <Link
              href="/all-tools"
              className="text-sm font-medium text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground hover:decoration-foreground"
            >
              Browse the directory
            </Link>
          </div>

          <div className="mt-8 grid gap-px overflow-hidden rounded-3xl border border-border bg-border md:grid-cols-3">
            {TOOL_CATEGORIES.map((cat) => {
              const CatIcon = cat.icon
              return (
                <div key={cat.key} className="bg-card/70 p-6">
                  <div className="flex items-center gap-2.5">
                    <span className={cn("inline-flex h-7 w-7 items-center justify-center rounded-lg", cat.bgColor)}>
                      <CatIcon className={cn("h-3.5 w-3.5", cat.color)} />
                    </span>
                    <h3 className="text-sm font-semibold">{cat.label}</h3>
                    {cat.key === "visual" && (
                      <span className="ml-auto rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-600 dark:text-rose-300">
                        Image tokens
                      </span>
                    )}
                  </div>
                  <ul className="mt-4 space-y-0.5">
                    {cat.tools.map((tool) => {
                      const ToolIcon = tool.icon
                      return (
                        <li key={tool.slug}>
                          <Link
                            href={tool.href}
                            className="group -mx-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm text-foreground/85 transition-colors hover:bg-accent hover:text-foreground"
                          >
                            <ToolIcon className={cn("h-4 w-4 shrink-0", tool.color)} />
                            {tool.name}
                            {tool.isFree && (
                              <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase leading-none text-emerald-600 dark:text-emerald-400">
                                Free
                              </span>
                            )}
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )
            })}
          </div>
        </section>
      </div>

      <PrivacyBand />

      <FAQ
        items={PRICING_FAQ}
        width="narrow"
        title={
          <>
            Pricing, <span className="font-accent font-normal italic">answered.</span>
          </>
        }
        description="Everything you need to know about plans, tokens and billing."
      />
    </div>
  )
}
