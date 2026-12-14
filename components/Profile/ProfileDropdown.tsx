"use client"

import { LogOut, CreditCard, Crown, Clock, Tag } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { User as SupabaseUser } from "@supabase/auth-helpers-nextjs"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { useTokenStore } from "@/lib/store"

interface ProfileDropdownProps {
  user: SupabaseUser
  onLogout: () => Promise<void>
}

export function ProfileDropdown({ user, onLogout }: ProfileDropdownProps) {
  const { remainingWords } = useTokenStore()

  const getInitials = (email: string) => {
    return email.charAt(0).toUpperCase()
  }

  const getDisplayName = (email: string) => {
    return email.split('@')[0]
  }

  const handleSignOut = async () => {
    try {
      await onLogout()
    } catch (error) {
      console.error('Error signing out:', error)
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="relative h-9 w-9 rounded-full p-0 ring-1 ring-border hover:ring-brand/50 focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:ring-offset-0">
          <Avatar className="h-9 w-9">
            <AvatarImage src={user.user_metadata?.avatar_url} alt={user.email || ''} />
            <AvatarFallback className="bg-[linear-gradient(135deg,#9384ff,#5b44ea)] text-white font-semibold">
              {getInitials(user.email || 'U')}
            </AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="w-64 rounded-xl p-1.5 shadow-xl"
        align="end"
        forceMount
      >
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col space-y-2">
            <div className="flex items-center space-x-2">
              <Avatar className="h-8 w-8">
                <AvatarImage src={user.user_metadata?.avatar_url} alt={user.email || ''} />
                <AvatarFallback className="bg-[linear-gradient(135deg,#9384ff,#5b44ea)] text-white text-xs">
                  {getInitials(user.email || 'U')}
                </AvatarFallback>
              </Avatar>
              <div className="flex flex-col space-y-1 leading-none">
                <p className="text-sm font-medium text-foreground">
                  {getDisplayName(user.email || 'User')}
                </p>
                <p className="text-xs text-muted-foreground truncate max-w-[180px]">
                  {user.email}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between px-2.5 py-2 rounded-lg border border-brand/20 bg-brand/[0.07]">
              <div className="flex items-center space-x-2">
                <Crown className="h-3.5 w-3.5 text-brand" />
                <span className="text-xs font-medium text-foreground tabular-nums">
                  {remainingWords.toLocaleString()} text tokens
                </span>
              </div>
              <Link href="/pricing" className="text-[11px] font-medium text-brand hover:underline underline-offset-2">
                Top up
              </Link>
            </div>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="cursor-pointer">
          <Link href="/history" className="flex items-center w-full">
            <Clock className="mr-2 h-4 w-4 text-muted-foreground" />
            <span>History</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer">
          <Link href="/billing" className="flex items-center w-full">
            <CreditCard className="mr-2 h-4 w-4 text-muted-foreground" />
            <span>Billing</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer">
          <Link href="/pricing" className="flex items-center w-full">
            <Tag className="mr-2 h-4 w-4 text-muted-foreground" />
            <span>Pricing</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="cursor-pointer text-red-600 dark:text-red-400 focus:text-red-600 dark:focus:text-red-400"
          onClick={handleSignOut}
        >
          <LogOut className="mr-2 h-4 w-4" />
          <span>Sign out</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
