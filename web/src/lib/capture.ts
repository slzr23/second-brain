import { createContext, useContext } from "react";

export type CaptureStep = "dream" | "note" | "task";

/** Lets any screen open the + sheet, straight on one of its forms. */
export const CaptureContext = createContext<{ open: (step?: CaptureStep) => void } | null>(null);

export function useCapture() {
  const value = useContext(CaptureContext);
  if (!value) throw new Error("useCapture must be used inside the shell");
  return value;
}
