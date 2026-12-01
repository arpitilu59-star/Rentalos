import { createContext, useContext } from "react";

export const LandlordOwner = createContext<string | null>(null);

export function useLandlordOwner() {
  const ownerId = useContext(LandlordOwner);
  if (!ownerId) throw new Error("Landlord sign-in required.");
  return ownerId;
}
