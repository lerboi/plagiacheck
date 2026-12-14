"use client"

import type React from "react"
import { useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Slider } from "@/components/ui/slider"
import { Button } from "@/components/ui/button"
import { loadStripe } from "@stripe/stripe-js"
import { FileText, Image as ImageIcon } from "lucide-react"
import type { User } from "@supabase/auth-helpers-nextjs"

const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!)

interface CustomPlanSliderProps {
  user: User | null
}

type TokenType = "words" | "images"

const WORD_MIN = 250
const WORD_MAX = 10000
const WORD_STEP = 50

const IMAGE_MIN = 50
const IMAGE_MAX = 2000
const IMAGE_STEP = 50

function calculateWordPrice(words: number): number {
  return Math.round(((words - WORD_MIN) / (WORD_MAX - WORD_MIN)) * (100 - 5) + 5)
}

function calculateImagePrice(images: number): number {
  // $5 base up to 50 images, then $0.05 per image (rounded to nearest dollar, minimum $5)
  return Math.max(5, Math.round(images * 0.05))
}

export const CustomPlanSlider: React.FC<CustomPlanSliderProps> = ({ user }) => {
  const [tokenType, setTokenType] = useState<TokenType>("words")
  const [wordCount, setWordCount] = useState(2500)
  const [imageCount, setImageCount] = useState(200)
  const [isLoading, setIsLoading] = useState(false)

  const wordPrice = calculateWordPrice(wordCount)
  const imagePrice = calculateImagePrice(imageCount)
  const totalPrice = tokenType === "words" ? wordPrice : imagePrice

  const handlePurchase = async () => {
    try {
      setIsLoading(true)

      if (!user) {
        window.location.href = "/signin?tab=register"
        return
      }

      const body =
        tokenType === "words"
          ? { wordCount, price: totalPrice }
          : { imageTokens: imageCount, price: totalPrice }

      const response = await fetch("/api/create-custom-checkout-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })

      const { url, error } = await response.json()

      if (error) {
        console.error("Error creating checkout session:", error)
        return
      }

      if (url) {
        window.location.href = url
      }
    } catch (error) {
      console.error("Error during checkout:", error)
    } finally {
      setIsLoading(false)
    }
  }

  const isWords = tokenType === "words"
  const sliderClass =
    "py-1 [&_.relative]:h-1.5 [&_.relative]:bg-muted [&_.relative>.absolute]:bg-brand [&_[role=slider]]:h-5 [&_[role=slider]]:w-5 [&_[role=slider]]:border-2 [&_[role=slider]]:border-brand [&_[role=slider]]:bg-background [&_[role=slider]]:shadow-sm"

  return (
    <div className="w-full">
      <motion.div
        className="w-full rounded-2xl border border-border bg-card p-6 md:p-8"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
      >
        {/* Header */}
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="text-base font-semibold tracking-[-0.01em]">Custom top-up</h3>
          <span className="text-xs text-muted-foreground">One-time purchase</span>
        </div>

        {/* Token type toggle */}
        <div
          role="tablist"
          aria-label="Token type"
          className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-muted/60 p-1"
        >
          {(["words", "images"] as TokenType[]).map((type) => {
            const isActive = tokenType === type
            const Icon = type === "words" ? FileText : ImageIcon
            const label = type === "words" ? "Word tokens" : "Image tokens"
            return (
              <button
                key={type}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setTokenType(type)}
                className={`inline-flex h-9 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${
                  isActive
                    ? "bg-background text-foreground shadow-sm ring-1 ring-border"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            )
          })}
        </div>

        {/* Slider section */}
        <AnimatePresence mode="wait" initial={false}>
          {isWords ? (
            <motion.div
              key="words"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="mt-7"
            >
              <p className="text-xs text-muted-foreground">You get</p>
              <p className="mt-1 flex items-baseline gap-2">
                <span className="text-4xl font-semibold tracking-[-0.03em] tabular-nums">
                  {wordCount.toLocaleString()}
                </span>
                <span className="text-sm text-muted-foreground">word tokens</span>
              </p>

              <Slider
                min={WORD_MIN}
                max={WORD_MAX}
                step={WORD_STEP}
                value={[wordCount]}
                onValueChange={(v) => setWordCount(v[0])}
                className={`mt-6 ${sliderClass}`}
                aria-label="Word tokens"
              />

              <div className="mt-3 flex justify-between font-mono text-[11px] text-muted-foreground tabular-nums">
                <span>250</span>
                <span>5,000</span>
                <span>10,000</span>
              </div>

              <p className="mt-5 text-[13px] leading-relaxed text-muted-foreground">
                For the plagiarism checker, AI detector, humanizer, paraphraser, summarizer, grammar checker and voice tools.
              </p>
            </motion.div>
          ) : (
            <motion.div
              key="images"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="mt-7"
            >
              <p className="text-xs text-muted-foreground">You get</p>
              <p className="mt-1 flex items-baseline gap-2">
                <span className="text-4xl font-semibold tracking-[-0.03em] tabular-nums">
                  {imageCount.toLocaleString()}
                </span>
                <span className="text-sm text-muted-foreground">image tokens</span>
              </p>

              <Slider
                min={IMAGE_MIN}
                max={IMAGE_MAX}
                step={IMAGE_STEP}
                value={[imageCount]}
                onValueChange={(v) => setImageCount(v[0])}
                className={`mt-6 ${sliderClass}`}
                aria-label="Image tokens"
              />

              <div className="mt-3 flex justify-between font-mono text-[11px] text-muted-foreground tabular-nums">
                <span>50</span>
                <span>1,000</span>
                <span>2,000</span>
              </div>

              <p className="mt-5 text-[13px] leading-relaxed text-muted-foreground">
                Image to Text uses 1 token per image. Charts, infographics and thumbnails use 2 per generation.
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Pricing summary + buy button */}
        <div className="mt-7 border-t border-border pt-6">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-muted-foreground">Total</span>
            <span className="text-3xl font-semibold tracking-[-0.03em] tabular-nums">${totalPrice}</span>
          </div>

          <Button
            className="mt-5 h-11 w-full rounded-full bg-brand font-semibold text-brand-foreground transition-colors hover:bg-brand/90"
            onClick={handlePurchase}
            disabled={isLoading || totalPrice === 0}
          >
            {isLoading
              ? "Processing..."
              : `Buy ${tokenType === "words" ? "Word" : "Image"} Tokens — $${totalPrice}`}
          </Button>
          <p className="mt-3 text-center text-xs text-muted-foreground">Secure checkout with Stripe. No subscription.</p>
        </div>
      </motion.div>
    </div>
  )
}
