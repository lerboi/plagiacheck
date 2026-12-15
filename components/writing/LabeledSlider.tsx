"use client"

import * as SliderPrimitive from "@radix-ui/react-slider"

import { cn } from "@/lib/utils"

interface LabeledSliderProps {
  value: number
  onChange: (value: number) => void
  min: number
  max: number
  step?: number
  /** Accessible name for the thumb (the shared Slider doesn't pass one through). */
  label: string
  /** Spoken value, e.g. "25 percent, about 180 words". */
  valueText?: string
  className?: string
}

export function LabeledSlider({ value, onChange, min, max, step = 1, label, valueText, className }: LabeledSliderProps) {
  return (
    <SliderPrimitive.Root
      value={[value]}
      onValueChange={(v) => onChange(v[0])}
      min={min}
      max={max}
      step={step}
      className={cn("relative flex w-full touch-none select-none items-center py-1.5", className)}
    >
      <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-primary/20">
        <SliderPrimitive.Range className="absolute h-full bg-primary" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-label={label}
        aria-valuetext={valueText}
        className="block h-4 w-4 rounded-full border border-primary/50 bg-background shadow transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </SliderPrimitive.Root>
  )
}
