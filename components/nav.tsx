"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Button } from "@/components/ui/button"
import { useTokenStore, TOKENS_CHANGED_EVENT } from "@/lib/store"
import {
  Menu,
  X,
  ChevronDown,
  ChevronRight,
  ArrowRight,
  History,
  LayoutGrid,
  CreditCard,
  Coins,
  ImageIcon,
  Sparkles,
} from "lucide-react"
import { useState, useEffect, useRef, type ReactNode } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import type { User } from "@supabase/auth-helpers-nextjs"
import { ThemeToggle, ThemeMenuRow } from "./theme-toggle"
import { ProfileDropdown } from "@/components/Profile/ProfileDropdown"
import { Logo } from "@/components/brand/Logo"
import { TOOL_CATEGORIES, TOOL_COUNT, type CatalogCategory } from "@/lib/tools-catalog"

export function Nav() {
  const { remainingWords, remainingImageTokens, guestTokens, fetchRemainingWords, fetchImageTokens, clearTokens } = useTokenStore()
  const supabase = createClientComponentClient()
  const [user, setUser] = useState<User | null>(null)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [isToolsOpen, setIsToolsOpen] = useState(false)
  const [expandedMobileCategory, setExpandedMobileCategory] = useState<string | null>(null)
  const toolsRef = useRef<HTMLDivElement>(null)
  const toolsButtonRef = useRef<HTMLButtonElement>(null)
  const pathname = usePathname()
  const onPlagiaAi = pathname === "/" || pathname === "/plagia-ai"

  const toolCategories: CatalogCategory[] = TOOL_CATEGORIES
  const onToolPage = toolCategories.some((c) => c.tools.some((t) => t.href === pathname)) || pathname === "/all-tools"
  const onPricing = pathname === "/pricing"

  // The bar is transparent over the hero and gains its frosted surface and
  // hairline once the page scrolls — so heroes read as full-bleed.
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  // Close the mega menu whenever the route changes.
  useEffect(() => {
    setIsToolsOpen(false)
  }, [pathname])

  useEffect(() => {
    let activeUserId: string | null = null

    const checkSession = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      setUser(session?.user || null)
      activeUserId = session?.user?.id || null

      if (session?.user) {
        await fetchRemainingWords(session.user.id)
        await fetchImageTokens(session.user.id)
      }
    }

    checkSession()

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null)
      activeUserId = session?.user?.id || null
      if (session?.user) {
        fetchRemainingWords(session.user.id)
        fetchImageTokens(session.user.id)
      }
    })

    const handleTokensChanged = () => {
      if (activeUserId) {
        fetchRemainingWords(activeUserId)
        fetchImageTokens(activeUserId)
      }
    }

    window.addEventListener(TOKENS_CHANGED_EVENT, handleTokensChanged)

    return () => {
      authListener.subscription.unsubscribe()
      window.removeEventListener(TOKENS_CHANGED_EVENT, handleTokensChanged)
    }
  }, [supabase.auth, fetchRemainingWords, fetchImageTokens])

  // Close mega menu on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        isToolsOpen &&
        toolsRef.current &&
        !toolsRef.current.contains(event.target as Node) &&
        toolsButtonRef.current &&
        !toolsButtonRef.current.contains(event.target as Node)
      ) {
        setIsToolsOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [isToolsOpen])

  // Lock body scroll while the mobile menu is open
  useEffect(() => {
    if (isMobileMenuOpen) {
      document.body.style.overflow = "hidden"
    } else {
      document.body.style.overflow = ""
    }
    return () => {
      document.body.style.overflow = ""
    }
  }, [isMobileMenuOpen])

  // Close mega menu on Escape
  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsToolsOpen(false)
        setIsMobileMenuOpen(false)
      }
    }
    document.addEventListener("keydown", handleEscape)
    return () => document.removeEventListener("keydown", handleEscape)
  }, [])

  const handleLogout = async () => {
    await supabase.auth.signOut()
    clearTokens()
    setUser(null)
    setIsMobileMenuOpen(false)
  }

  const toggleMobileMenu = () => {
    setIsMobileMenuOpen(!isMobileMenuOpen)
    setExpandedMobileCategory(null)
  }

  const closeMobileMenu = () => {
    setIsMobileMenuOpen(false)
    setExpandedMobileCategory(null)
  }

  const toggleMobileCategory = (label: string) => {
    setExpandedMobileCategory(expandedMobileCategory === label ? null : label)
  }

  const solid = scrolled || isToolsOpen || isMobileMenuOpen

  return (
    <nav
      className={`sticky top-0 z-50 transition-[background-color,border-color,box-shadow] duration-300 border-b ${
        solid
          ? "border-border/70 bg-background/80 backdrop-blur-xl supports-[backdrop-filter]:bg-background/65 shadow-[0_1px_0_0_hsl(var(--foreground)/0.02),0_8px_24px_-12px_hsl(var(--foreground)/0.12)]"
          : "border-transparent bg-background/0"
      }`}
    >
      <div className="relative w-full flex h-14 items-center justify-between gap-4 px-4 sm:px-6">
        {/* Left cluster: logo + primary links */}
        <div className="flex items-center gap-6 min-w-0">
          <Logo onClick={closeMobileMenu} />

          <div className="hidden lg:flex items-center gap-0.5">
            <button
              ref={toolsButtonRef}
              onClick={() => setIsToolsOpen(!isToolsOpen)}
              className={`relative h-8 text-[13.5px] font-medium gap-1.5 px-3 inline-flex items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${
                isToolsOpen || onToolPage
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:text-foreground hover:bg-accent/70"
              }`}
              aria-expanded={isToolsOpen}
              aria-haspopup="true"
              aria-controls="nav-tools-panel"
            >
              Tools
              <span className="font-mono text-[10px] text-muted-foreground/80 tabular-nums">{TOOL_COUNT}</span>
              <ChevronDown className={`h-3.5 w-3.5 opacity-60 transition-transform duration-200 ${isToolsOpen ? "rotate-180" : ""}`} />
            </button>

            <Link
              href="/"
              className={`h-8 px-3 inline-flex items-center gap-1.5 text-[13.5px] font-medium rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${
                onPlagiaAi ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground hover:bg-accent/70"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-brand" />
              PlagiaAI
            </Link>

            <Link
              href="/pricing"
              className={`h-8 px-3 inline-flex items-center text-[13.5px] font-medium rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${
                onPricing ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground hover:bg-accent/70"
              }`}
            >
              Pricing
            </Link>
          </div>
        </div>

        {/* Desktop Right Side */}
        <div className="hidden lg:flex items-center gap-2">
          <TokenBadge user={user} remainingWords={remainingWords} remainingImageTokens={remainingImageTokens} guestTokens={guestTokens} />
          <ThemeToggle />

          {user ? (
            <ProfileDropdown user={user} onLogout={handleLogout} />
          ) : (
            <>
              <Link
                href="/signin"
                className="h-8 px-3 inline-flex items-center text-[13.5px] font-medium rounded-full text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                Log in
              </Link>
              <Link
                href="/signin?tab=register"
                title="Sign up free — 1,000 tokens to start"
                className="group h-8 pl-3.5 pr-3 inline-flex items-center gap-1.5 text-[13.5px] font-medium rounded-full bg-foreground text-background hover:bg-foreground/90 transition-colors shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Start free
                <ArrowRight className="h-3.5 w-3.5 transition-transform motion-safe:group-hover:translate-x-0.5" />
              </Link>
            </>
          )}
        </div>

        {/* Mobile Menu Button */}
        <div className="lg:hidden flex items-center gap-2">
          <MobileTokenBadge user={user} remainingWords={remainingWords} remainingImageTokens={remainingImageTokens} guestTokens={guestTokens} />

          <button
            onClick={toggleMobileMenu}
            className="h-9 w-9 inline-flex items-center justify-center rounded-full border border-border/70 bg-background/60 hover:bg-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            aria-label={isMobileMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={isMobileMenuOpen}
          >
            {isMobileMenuOpen ? <X className="h-[18px] w-[18px]" /> : <Menu className="h-[18px] w-[18px]" />}
          </button>
        </div>
      </div>

      {/* Mega Menu Panel — a full-width sheet under the bar, so it never
          overflows the viewport on narrower desktops. */}
      <AnimatePresence>
        {isToolsOpen && (
          <motion.div
            ref={toolsRef}
            id="nav-tools-panel"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="hidden lg:block absolute inset-x-0 top-full border-b border-border/70 bg-popover shadow-[0_24px_48px_-24px_hsl(var(--foreground)/0.25)]"
          >
            <div className="mx-auto max-w-6xl px-6 py-6 grid grid-cols-[1.05fr_1fr_1fr_1fr] gap-6">
              {/* Featured: PlagiaAI */}
              <Link
                href="/"
                onClick={() => setIsToolsOpen(false)}
                className="group relative flex flex-col justify-between overflow-hidden rounded-2xl p-5 ring-gradient focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <div
                  aria-hidden="true"
                  className="absolute inset-0 -z-10 opacity-90"
                  style={{
                    background:
                      "radial-gradient(120% 90% at 0% 0%, hsl(var(--brand) / 0.28), transparent 60%), radial-gradient(90% 80% at 100% 100%, hsl(318 80% 66% / 0.16), transparent 60%)",
                  }}
                />
                <div>
                  <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-brand-foreground shadow-brand-glow">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <p className="mt-4 text-[15px] font-semibold tracking-tight">PlagiaAI</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
                    Describe the job in plain words. PlagiaAI picks the right tool, runs it, and explains the result.
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1 text-[13px] font-medium text-foreground">
                  Open the chat
                  <ArrowRight className="h-3.5 w-3.5 transition-transform motion-safe:group-hover:translate-x-0.5" />
                </span>
              </Link>

              {toolCategories.map((category) => (
                <div key={category.label} className="min-w-0">
                  <p className="mb-2 px-2 font-mono text-[10.5px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                    {category.label}
                  </p>
                  <div className="space-y-0.5">
                    {category.tools.map((tool) => (
                      <Link
                        key={tool.name}
                        href={tool.href}
                        onClick={() => setIsToolsOpen(false)}
                        className={`group flex items-start gap-2.5 rounded-lg px-2 py-[7px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${
                          pathname === tool.href ? "bg-accent" : "hover:bg-accent/70"
                        }`}
                      >
                        <span className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border/60 ${tool.bgColor} transition-transform motion-safe:group-hover:scale-105`}>
                          <tool.icon className={`h-3.5 w-3.5 ${tool.color}`} />
                        </span>
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-[13.5px] font-medium leading-5">{tool.name}</span>
                            {tool.isFree && <MenuBadge tone="free">Free</MenuBadge>}
                          </span>
                          <span className="block truncate text-[12px] leading-4 text-muted-foreground">{tool.short}</span>
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="border-t border-border/60">
              <div className="mx-auto max-w-6xl px-6 py-3 flex items-center justify-between text-[12.5px] text-muted-foreground">
                <span className="inline-flex items-center gap-2">
                  <ImageIcon className="h-3.5 w-3.5 text-rose-500" />
                  Image &amp; visual tools use image tokens. Word Counter and Text to Speech are free.
                </span>
                <Link
                  href="/all-tools"
                  onClick={() => setIsToolsOpen(false)}
                  className="group inline-flex items-center gap-1 font-medium text-foreground hover:underline underline-offset-4"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Browse all tools
                  <ChevronRight className="h-3.5 w-3.5 transition-transform motion-safe:group-hover:translate-x-0.5" />
                </Link>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Menu Overlay */}
      <AnimatePresence>
      {isMobileMenuOpen && (
        <div className="lg:hidden">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 top-14 bg-background/40 backdrop-blur-sm z-40"
            onClick={closeMobileMenu}
          />
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            /* max-h-sheet-dvh (globals.css) sizes the panel against the
               viewport as it actually is, so its bottom edge lands above
               Safari's bottom bar instead of behind it. flex-col then splits
               the panel into a scrolling body and a pinned footer, so the auth
               buttons stay reachable however long the tool list gets. */
            className="fixed top-14 left-0 right-0 bg-background border-b border-border/70 shadow-[0_24px_48px_-24px_hsl(var(--foreground)/0.3)] z-50 max-h-sheet-dvh flex flex-col"
          >
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-2">

              {/* Token summary — one quiet line. The nav bar already shows
                  the live counts next to the menu button, so this only adds
                  the labels those bare numbers are missing. */}
              <MobileTokenSummary user={user} remainingWords={remainingWords} remainingImageTokens={remainingImageTokens} guestTokens={guestTokens} onNavigate={closeMobileMenu} />

              {/* Featured: PlagiaAI (mobile). The one accented row in the
                  sheet — a faint tint rather than a bordered gradient card, so
                  it still reads as "first" without boxing itself off. */}
              <Link
                href="/"
                onClick={closeMobileMenu}
                className={`flex items-center gap-3 py-3 px-3 rounded-xl border transition-colors ${
                  onPlagiaAi ? "border-brand/30 bg-brand/10" : "border-brand/15 bg-brand/[0.06] hover:bg-brand/10"
                }`}
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-brand-foreground shrink-0">
                  <Sparkles className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block font-medium text-sm">PlagiaAI</span>
                  <span className="block text-xs text-muted-foreground">One chat that runs every tool</span>
                </span>
                <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 ml-auto" />
              </Link>

              {/* Categorized Tool Sections — plain accordion rows that match
                  the links below them. The category icon keeps its colour so
                  the three groups stay scannable; everything else (card
                  border, icon chip, two-column grid) is dropped. */}
              {toolCategories.map((category) => {
                const isExpanded = expandedMobileCategory === category.label
                return (
                  <div key={category.label}>
                    <button
                      onClick={() => toggleMobileCategory(category.label)}
                      className={`flex items-center gap-3 w-full py-3 px-3 rounded-lg transition-colors ${
                        isExpanded ? "bg-accent/60" : "hover:bg-accent"
                      }`}
                      aria-expanded={isExpanded}
                    >
                      <category.icon className={`h-5 w-5 shrink-0 ${category.color}`} />
                      <span className="font-medium text-sm">{category.label}</span>
                      <span className="text-xs text-muted-foreground">{category.tools.length}</span>
                      <ChevronDown className={`h-4 w-4 text-muted-foreground shrink-0 ml-auto transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`} />
                    </button>

                    {/* One tool per row: the old two-column grid truncated
                        half the names ("Speech to...", "Voice to E..."). */}
                    {isExpanded && (
                      <div className="mt-0.5 mb-1 pl-3 border-l border-border/60 ml-5 space-y-0.5">
                        {category.tools.map((tool) => (
                          <Link
                            key={tool.name}
                            href={tool.href}
                            className="flex items-center gap-2.5 py-2 px-3 rounded-lg hover:bg-accent transition-colors"
                            onClick={closeMobileMenu}
                          >
                            <tool.icon className={`h-4 w-4 shrink-0 ${tool.color}`} />
                            <span className="text-sm truncate">{tool.name}</span>
                            {tool.isFree && <MenuBadge tone="free">Free</MenuBadge>}
                            {tool.usesImageTokens && <MenuBadge tone="img">Img</MenuBadge>}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}

              {/* Other Links */}
              <div className="space-y-1 pt-2 border-t border-border/60">
                <Link
                  href="/all-tools"
                  className="flex items-center gap-3 py-3 px-3 rounded-lg hover:bg-accent transition-colors"
                  onClick={closeMobileMenu}
                >
                  <LayoutGrid className="h-5 w-5 text-muted-foreground" />
                  <span className="font-medium text-sm">All Tools</span>
                </Link>
                <Link
                  href="/pricing"
                  className="flex items-center gap-3 py-3 px-3 rounded-lg hover:bg-accent transition-colors"
                  onClick={closeMobileMenu}
                >
                  <CreditCard className="h-5 w-5 text-muted-foreground" />
                  <span className="font-medium text-sm">Pricing</span>
                </Link>
                {user && (
                  <>
                    <Link
                      href="/history"
                      className="flex items-center gap-3 py-3 px-3 rounded-lg hover:bg-accent transition-colors"
                      onClick={closeMobileMenu}
                    >
                      <History className="h-5 w-5 text-muted-foreground" />
                      <span className="font-medium text-sm">History</span>
                    </Link>
                    <Link
                      href="/billing"
                      className="flex items-center gap-3 py-3 px-3 rounded-lg hover:bg-accent transition-colors"
                      onClick={closeMobileMenu}
                    >
                      <Coins className="h-5 w-5 text-muted-foreground" />
                      <span className="font-medium text-sm">Billing</span>
                    </Link>
                  </>
                )}

                {/* Theme — the same row as the links above it, so a display
                    setting stops outweighing the actual navigation. */}
                <ThemeMenuRow />
              </div>
            </div>

            {/* Auth Buttons — pinned below the scroll area so they are never
                pushed under Safari's bottom bar. pb-safe keeps them clear of
                the home indicator too. */}
            <div className="shrink-0 border-t border-border/60 bg-background px-4 pt-3 pb-safe">
              <div className="space-y-2">
                {user ? (
                  <div className="space-y-2">
                    <div className="text-sm text-muted-foreground px-3 py-2 bg-accent/40 rounded-lg truncate">
                      {user.email}
                    </div>
                    <Button
                      variant="outline"
                      className="w-full h-10 rounded-full focus-visible:ring-0 focus-visible:ring-offset-0"
                      onClick={handleLogout}
                    >
                      Sign out
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <Button variant="outline" className="w-full h-10 rounded-full focus-visible:ring-0 focus-visible:ring-offset-0" asChild onClick={closeMobileMenu}>
                        <Link href="/signin">Log in</Link>
                      </Button>
                      <Button className="w-full h-10 rounded-full focus-visible:ring-0 focus-visible:ring-offset-0" asChild onClick={closeMobileMenu}>
                        <Link href="/signin?tab=register">Start free</Link>
                      </Button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
      </AnimatePresence>
    </nav>
  )
}

// ── Token display sub-components ────────────────────────────────────────────

interface TokenBadgeProps {
  user: User | null
  remainingWords: number
  remainingImageTokens: number
  guestTokens: number
}

function TokenBadge({ user, remainingWords, remainingImageTokens, guestTokens: _guestTokens }: TokenBadgeProps) {
  // Signed out, the "Start free" button already carries the offer — a second
  // sign-up pill here would just be a third call to action in one bar.
  if (!user) return null

  return (
    <div
      className="flex items-center h-8 rounded-full border border-border/80 bg-card/60 divide-x divide-border/80 overflow-hidden text-xs shadow-sm"
      title={`${remainingWords.toLocaleString()} text tokens · ${remainingImageTokens} image tokens`}
    >
      <Link
        href="/billing"
        className="flex items-center gap-1.5 px-3 h-full hover:bg-accent/60 transition-colors"
        title="Text tokens — used by writing and voice tools"
      >
        <Coins className="h-3.5 w-3.5 text-brand shrink-0" />
        <span className="font-semibold tabular-nums">{remainingWords.toLocaleString()}</span>
        <span className="text-muted-foreground hidden xl:inline">text</span>
      </Link>
      <Link
        href="/pricing"
        className="flex items-center gap-1.5 px-3 h-full hover:bg-accent/60 transition-colors"
        title="Image tokens — used for visual tools"
      >
        <ImageIcon className="h-3.5 w-3.5 text-rose-500 shrink-0" />
        <span className="font-semibold tabular-nums">{remainingImageTokens}</span>
        <span className="text-muted-foreground hidden xl:inline">image</span>
      </Link>
    </div>
  )
}

function MenuBadge({ tone, children }: { tone: "free" | "img"; children: ReactNode }) {
  return (
    <span
      className={`shrink-0 rounded-full px-1.5 py-[3px] font-mono text-[9px] font-semibold uppercase leading-none tracking-wider ${
        tone === "free"
          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
          : "bg-rose-500/15 text-rose-600 dark:text-rose-400"
      }`}
    >
      {children}
    </span>
  )
}

function MobileTokenBadge({ user, remainingWords, remainingImageTokens, guestTokens: _guestTokens }: TokenBadgeProps) {
  if (!user) {
    return (
      <Link
        href="/signin?tab=register"
        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-foreground text-background text-xs font-semibold"
        title="Sign up free — 1,000 tokens to start"
      >
        Start free
      </Link>
    )
  }

  return (
    <div className="flex items-center h-8 rounded-full border border-border/80 bg-card/60 divide-x divide-border/80 overflow-hidden">
      <div className="flex items-center gap-1 px-2.5 h-full">
        <Coins className="h-3 w-3 text-brand" />
        <span className="text-xs font-semibold tabular-nums">{remainingWords.toLocaleString()}</span>
      </div>
      <div className="flex items-center gap-1 px-2.5 h-full">
        <ImageIcon className="h-3 w-3 text-rose-500" />
        <span className="text-xs font-semibold tabular-nums">{remainingImageTokens}</span>
      </div>
    </div>
  )
}

function MobileTokenSummary({ user, remainingWords, remainingImageTokens, guestTokens: _guestTokens, onNavigate }: TokenBadgeProps & { onNavigate: () => void }) {
  if (!user) {
    // Signed out: the nav bar already carries a "Sign up" pill and the sheet
    // pins a "Get Started" button, so this is a quiet reminder of what signing
    // up gives you rather than a third competing call to action.
    return (
      <Link
        href="/signin?tab=register"
        onClick={onNavigate}
        className="flex items-center gap-3 py-3 px-3 rounded-lg hover:bg-accent transition-colors"
      >
        <Sparkles className="h-5 w-5 text-brand shrink-0" />
        <span className="font-medium text-sm">Sign up free</span>
        <span className="text-xs text-muted-foreground">1,000 tokens to start</span>
      </Link>
    )
  }

  // Signed in: one line. The counts are already live in the nav bar badge —
  // this exists to label them, which two bare numbers behind icons cannot.
  return (
    <div className="flex items-center gap-3 py-3 px-3">
      <Coins className="h-5 w-5 text-muted-foreground shrink-0" />
      <span className="text-sm text-muted-foreground">
        <span className="font-medium text-foreground tabular-nums">{remainingWords.toLocaleString()}</span> text
        <span className="mx-1.5 text-border">|</span>
        <span className="font-medium text-foreground tabular-nums">{remainingImageTokens}</span> image
      </span>
    </div>
  )
}
