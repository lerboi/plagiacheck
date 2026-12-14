"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import Link from "next/link"
import { Nav } from "@/components/nav"
import { HeroBackdrop } from "@/components/marketing/primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Lock, Eye, EyeOff, AlertCircle, CheckCircle, Loader2, ShieldCheck } from "lucide-react"
import { motion, AnimatePresence } from "framer-motion"

export default function ResetPasswordPage() {
  const supabase = createClientComponentClient()
  const router = useRouter()
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [hasRecoverySession, setHasRecoverySession] = useState<boolean | null>(null)
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    // Only a genuine password-recovery flow may show the form. A plain
    // existing session (user already signed in, no recovery link) is NOT
    // enough — we require the PASSWORD_RECOVERY event or a recovery token
    // in the URL hash.
    let isRecovery = false

    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        isRecovery = true
        setHasRecoverySession(true)
      }
    })

    // The PASSWORD_RECOVERY event can fire before this listener attaches.
    // Recovery links arrive in two shapes depending on the auth flow:
    // implicit flow puts "type=recovery" in the hash; PKCE flow puts a
    // "?code=" query param (exchanged for a session on load, which may
    // emit SIGNED_IN instead of PASSWORD_RECOVERY). Accept either link
    // shape as a recovery signal — a plain signed-in visit has neither.
    if (typeof window !== "undefined") {
      const hasRecoveryHash = window.location.hash.includes("type=recovery")
      const hasPkceCode = new URLSearchParams(window.location.search).has("code")
      if (hasRecoveryHash || hasPkceCode) {
        isRecovery = true
        setHasRecoverySession(true)
      }
    }

    // If no recovery signal arrives shortly, treat the visit as invalid.
    const timer = setTimeout(() => {
      if (!isRecovery) setHasRecoverySession(false)
    }, 2500)

    return () => {
      listener.subscription.unsubscribe()
      clearTimeout(timer)
    }
  }, [supabase])

  // Clear the post-success redirect timer if the page unmounts first.
  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current)
    }
  }, [])

  const validatePassword = (pwd: string) => {
    if (pwd.length < 8) return "Password must be at least 8 characters."
    if (!/[A-Z]/.test(pwd)) return "Password must contain an uppercase letter."
    if (!/[!@#$%^&*(),.?":{}|<>]/.test(pwd))
      return "Password must contain a special character."
    return null
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(null)

    const v = validatePassword(password)
    if (v) {
      setError(v)
      return
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.")
      return
    }

    setIsLoading(true)
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) throw updateError
      setSuccess("Password updated. Redirecting you to sign in...")
      await supabase.auth.signOut()
      redirectTimerRef.current = setTimeout(() => router.push("/signin"), 1500)
    } catch (err: any) {
      setError(err?.message || "Could not update password. The reset link may have expired.")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden">
      <Nav />
      <HeroBackdrop intensity="subtle" />
      <div className="relative container mx-auto px-4 py-16 md:py-24">
        <motion.div
          className="max-w-md mx-auto"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <Card className="rounded-3xl border-border bg-card/85 shadow-[0_40px_80px_-40px_rgba(0,0,0,0.55)] backdrop-blur-xl">
            <CardHeader className="space-y-2 p-7 pb-4 sm:p-8 sm:pb-4">
              <span className="mb-2 inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-brand/25 bg-brand/10">
                <ShieldCheck className="h-5 w-5 text-brand" />
              </span>
              <CardTitle className="text-[26px] font-semibold tracking-[-0.03em]">Set a new password</CardTitle>
              <CardDescription>
                Enter your new password below.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-7 pt-2 sm:p-8 sm:pt-2">
              {hasRecoverySession === null ? (
                <div
                  className="flex flex-col items-center justify-center gap-3 py-8"
                  role="status"
                  aria-live="polite"
                >
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  <p className="text-xs text-muted-foreground">
                    Verifying your reset link…
                  </p>
                </div>
              ) : hasRecoverySession === false ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-2 p-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg">
                    <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
                    <p className="text-sm text-amber-700 dark:text-amber-300">
                      This page can only be opened from the password reset link in your email. If your link has expired, request a new one.
                    </p>
                  </div>
                  <Button asChild className="w-full rounded-full" variant="outline">
                    <Link href="/forgot-password">Request a new reset link</Link>
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                  <div className="space-y-2">
                    <Label htmlFor="new-password" className="text-sm font-medium">
                      New password
                    </Label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="new-password"
                        type={showPassword ? "text" : "password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="pl-10 pr-10 h-11 rounded-xl bg-background/60"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="confirm-password" className="text-sm font-medium">
                      Confirm password
                    </Label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="confirm-password"
                        type={showPassword ? "text" : "password"}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="pl-10 h-11 rounded-xl bg-background/60"
                        required
                      />
                    </div>
                  </div>

                  <AnimatePresence>
                    {error && (
                      <motion.div
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        role="alert"
                        className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg"
                      >
                        <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400" />
                        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
                      </motion.div>
                    )}
                    {success && (
                      <motion.div
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        role="status"
                        aria-live="polite"
                        className="flex items-center gap-2 p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg"
                      >
                        <CheckCircle className="h-4 w-4 text-green-600 dark:text-green-400" />
                        <p className="text-sm text-green-700 dark:text-green-300">{success}</p>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <Button
                    type="submit"
                    className="w-full h-11 rounded-full bg-brand text-brand-foreground font-semibold shadow-brand-glow hover:bg-brand/90"
                    disabled={isLoading}
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Updating...
                      </>
                    ) : (
                      "Update password"
                    )}
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  )
}
