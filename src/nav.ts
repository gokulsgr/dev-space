import { createContext, useContext } from "react";

/** Lets any screen switch the active tab (used by the Storage dashboard). */
export const NavContext = createContext<(tabId: string) => void>(() => {});

export function useNavigate(): (tabId: string) => void {
  return useContext(NavContext);
}
