import { useEffect, useState } from "react";

function detectPWA(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    (window.navigator as { standalone?: boolean }).standalone === true
  );
}

export function useIsPWA(): boolean {
  const [isPWA, setIsPWA] = useState(detectPWA);

  useEffect(() => {
    const mq = window.matchMedia("(display-mode: standalone)");
    const handler = () => setIsPWA(detectPWA());
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  return isPWA;
}
