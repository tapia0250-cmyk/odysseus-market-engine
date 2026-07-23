import { type ReactNode } from "react";

export function AnimatedContent({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  return <div className={`odysseus-reveal ${className}`} style={{ animationDelay: `${delay}ms` }}>{children}</div>;
}
