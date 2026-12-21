import { createContext, createElement, useContext, type ReactNode } from "react";
import type { CareerGame } from "@/types/career";
import { setActiveCareerGame } from "@/lib/ratingScale";

/**
 * The game of the career on screen, for any component that has to behave
 * differently in PES mode (which stats exist, which readers apply).
 *
 * Defaults to EA FC: a component rendered outside a career, or before this
 * existed, keeps exactly the behaviour it always had.
 */
const CareerGameContext = createContext<CareerGame>("eafc");

export function CareerGameProvider({ game, children }: { game: CareerGame; children: ReactNode }) {
  // Set while rendering, before any child: the rating colours read it, and
  // many of them are plain functions with no hook to ask.
  setActiveCareerGame(game);
  return createElement(CareerGameContext.Provider, { value: game }, children);
}

export function useCareerGame(): CareerGame {
  return useContext(CareerGameContext);
}

export function useIsPes(): boolean {
  return useContext(CareerGameContext) === "pes";
}
