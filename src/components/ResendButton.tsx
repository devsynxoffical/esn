"use client";

import { useEffect, useState } from "react";

/** Submit button that unlocks after a countdown (seconds). */
export default function ResendButton({ wait }: { wait: number }) {
  const [left, setLeft] = useState(wait);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return (
    <button className="font-semibold text-acc hover:underline disabled:cursor-not-allowed disabled:text-mute disabled:no-underline" disabled={left > 0}>
      {left > 0 ? `Send a new code in ${left}s` : "Send a new code"}
    </button>
  );
}
