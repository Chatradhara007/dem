import { useEffect, useState } from "react";
import type { Member } from "@shared/contracts/types";
import { useApp } from "./context";

/** Live rows of one circle collection. */
export function useCollection<T>(name: string): T[] | null {
  const { backend } = useApp();
  const [rows, setRows] = useState<T[] | null>(null);
  useEffect(() => backend.live.watchCollection<T>(backend.circleId, name, setRows), [backend, name]);
  return rows;
}

/** The diarist of the circle (the person proposals and memories are for). */
export function useDiarist(): Member | null {
  const members = useCollection<Member>("members");
  return members?.find((m) => m.role === "diarist") ?? null;
}
