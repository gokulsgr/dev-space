import { createContext, useContext } from "react";

/** True when the surrounding tab is the one currently shown. All tabs stay
 *  mounted (to preserve their state), so screens read this to gate global
 *  keyboard listeners and focus checks to only the visible tab. */
export const ActiveContext = createContext(true);

export function useIsActive(): boolean {
  return useContext(ActiveContext);
}
