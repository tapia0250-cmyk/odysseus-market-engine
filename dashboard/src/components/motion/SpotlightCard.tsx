import { type CSSProperties, type ReactNode, useState } from "react";

export function SpotlightCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  const [position, setPosition] = useState({ x: 50, y: 50 });
  return (
    <div
      className={`odysseus-spotlight ${className}`}
      onPointerMove={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        setPosition({ x: ((event.clientX - rect.left) / rect.width) * 100, y: ((event.clientY - rect.top) / rect.height) * 100 });
      }}
      style={{ "--spot-x": `${position.x}%`, "--spot-y": `${position.y}%` } as CSSProperties}
    >
      {children}
    </div>
  );
}
