import { useEffect, useState, type ComponentType } from "react";

/** A place in the app, and how many steps into it that is. */
interface Place {
  path: string;
  step: number;
}

const tabs = ["/", "/lists", "/new", "/gifting", "/people"];
const depth = (path: string) => path.split("/").filter(Boolean).length;

/** How a screen comes in: from the right going deeper, from the left going back, or in its place. */
export function wayTo(from: Place | undefined, to: Place): string {
  // the first paint waits for nothing
  if (!from || from.path === to.path) return "";
  if (tabs.includes(from.path) && tabs.includes(to.path)) return "animate-across";
  if (to.step < from.step) return "animate-back";
  // a step that took the place of the one before leads up as well as on
  if (to.step === from.step && depth(to.path) < depth(from.path)) return "animate-back";
  return tabs.includes(to.path) ? "animate-across" : "animate-deeper";
}

const here = (): Place => ({
  path: window.location.pathname,
  // the router counts them, because the browser does not tell
  step: (window.history.state as { __TSR_index?: number } | null)?.__TSR_index ?? 0,
});

let last: Place | undefined;

/** A page that comes in the way that leads to it. */
export const moving = (Page: ComponentType) =>
  function Moving() {
    const [way] = useState(() => wayTo(last, here()));
    useEffect(() => {
      last = here();
    }, []);

    return (
      // what is still on its way in does not make the page wider
      <div className="-mx-4 overflow-x-clip px-4">
        <div className={way}>
          <Page />
        </div>
      </div>
    );
  };
