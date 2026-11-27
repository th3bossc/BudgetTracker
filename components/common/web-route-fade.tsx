import { useIsFocused } from "@react-navigation/native";
import { useLayoutEffect, useRef, type ReactNode } from "react";

// Only installed on the root web stack. Keep the routed subtree mounted on Back.
export function WebRouteFade({ children }: { children: ReactNode }) {
  const node = useRef<HTMLDivElement>(null);
  const focused = useIsFocused();
  useLayoutEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!focused || preference.matches) return;
    const animation = node.current?.animate?.(
      [{ opacity: 0.78 }, { opacity: 1 }],
      150,
    );
    const stop = () => animation?.cancel();
    preference.addEventListener("change", stop);
    return () => {
      stop();
      preference.removeEventListener("change", stop);
    };
  }, [focused]);
  return (
    <div
      ref={node}
      style={{
        display: "flex",
        flex: 1,
        flexDirection: "column",
        minHeight: 0,
        minWidth: 0,
      }}
    >
      {children}
    </div>
  );
}
