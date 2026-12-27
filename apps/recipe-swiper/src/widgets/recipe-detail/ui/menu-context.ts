import { createContext, useContext } from "react";

export const MenuOpenContext = createContext<((open: boolean) => void) | null>(null);

export function useCloseRecipeMenu(): () => void {
  const setMenuOpen = useContext(MenuOpenContext);
  return () => {
    setMenuOpen?.(false);
  };
}
