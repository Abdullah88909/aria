// Small shadcn/ui-style building blocks, hand-written with Tailwind (no UI library needed).
import * as React from "react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "outline" | "ghost" | "danger";
type Size = "sm" | "md" | "icon";

const VARIANTS: Record<Variant, string> = {
  primary: "action-primary",
  secondary: "action-secondary bg-zinc-800 text-zinc-100 hover:bg-zinc-700",
  outline: "action-outline bg-transparent text-zinc-200 ring-1 ring-inset ring-zinc-700 hover:bg-zinc-800/60 hover:ring-zinc-600",
  ghost: "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200",
  danger: "bg-red-500/10 text-red-300 hover:bg-red-500/20",
};
const SIZES: Record<Size, string> = {
  sm: "h-8 px-3 text-xs",
  md: "h-10 px-4 text-sm",
  icon: "h-8 w-8",
};

// Class names for a button, so links (<Link>) can look like buttons too.
// Hover glow, a small press "squish", and a visible focus ring for keyboard users.
export function buttonClass(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(
    "action-control inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium transition-colors duration-150",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/70 focus-visible:ring-offset-1 focus-visible:ring-offset-zinc-950",
    "disabled:pointer-events-none disabled:opacity-40",
    VARIANTS[variant],
    SIZES[size],
    className,
  );
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size };
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = "primary", size = "md", type = "button", ...props },
  ref,
) {
  return <button ref={ref} type={type} className={buttonClass(variant, size, className)} {...props} />;
});

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("surface-card rounded-xl transition-colors duration-150", className)} {...props} />;
}
export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1 p-5 pb-3", className)} {...props} />;
}
export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn("text-base font-semibold tracking-tight text-zinc-100", className)} {...props} />;
}
export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-[13px] leading-relaxed text-zinc-400", className)} {...props} />;
}
export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5 pt-2", className)} {...props} />;
}

type BadgeVariant = "neutral" | "accent" | "success" | "warning" | "danger" | "outline";
const BADGES: Record<BadgeVariant, string> = {
  neutral: "bg-zinc-800/80 text-zinc-400",
  accent: "bg-indigo-500/10 text-indigo-300 ring-1 ring-inset ring-indigo-500/20",
  success: "bg-emerald-500/10 text-emerald-300 ring-1 ring-inset ring-emerald-500/20",
  warning: "bg-amber-500/10 text-amber-300 ring-1 ring-inset ring-amber-500/20",
  danger: "bg-red-500/10 text-red-300 ring-1 ring-inset ring-red-500/20",
  outline: "text-zinc-500 ring-1 ring-inset ring-zinc-700/60",
};
export function Badge({ className, variant = "neutral", ...props }: React.HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium", BADGES[variant], className)} {...props} />;
}

const FIELD = "w-full rounded-lg border border-zinc-800/70 bg-zinc-950/50 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 transition-colors duration-200 hover:border-zinc-700 focus:border-indigo-500/60 focus:outline-none focus:ring-4 focus:ring-indigo-500/15 disabled:opacity-60";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={cn(FIELD, "h-10", className)} {...props} />;
});

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...props }, ref) {
  return <textarea ref={ref} className={cn(FIELD, "py-2 leading-relaxed", className)} {...props} />;
});

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-lg", className)} />;
}

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("text-xs font-medium text-zinc-300", className)} {...props} />;
}
