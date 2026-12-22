/**
 * Which app is on screen now. בית keeps several apps open at once (see
 * src/bayit/OpenApps.js): the ones in the background stay mounted but
 * hidden, so the phone's "back" and the edge swipe must reach only the app
 * on screen. null = the salary app or בית's home screen.
 */
import React from "react";

let active = null;
export const setActiveAppId = (id) => {
  active = id || null;
};
export const activeAppId = () => active;

/** The id of the app a part is drawn in (MiniAppScreen provides it). */
export const AppIdContext = React.createContext(null);

/** How many apps the user built may stay open; opening one more closes the one used longest ago. */
export const MAX_OPEN_APPS = 4;

/**
 * The new list of open apps after `id` is opened: it moves to the end (the
 * most recent). Past `max` apps the user built, the one used longest ago
 * is closed. `keep` (the salary app) is never closed this way.
 */
export function withOpened(ids, id, max = MAX_OPEN_APPS, keep = "salary") {
  const next = ids.filter((x) => x !== id).concat(id);
  let extra = next.filter((x) => x !== keep).length - max;
  return extra > 0 ? next.filter((x) => x === keep || x === id || extra-- <= 0) : next;
}
