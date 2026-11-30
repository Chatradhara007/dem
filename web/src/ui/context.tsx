import { createContext, useContext } from "react";
import type { Backend, SessionUser } from "../services";

export interface AppCtx {
  backend: Backend;
  user: SessionUser;
}

export const AppContext = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp outside AppContext");
  return ctx;
}

/** uid of the person the circle is about (the diarist). */
export const DIARIST_UID_FIXTURE = "demo-rama";
