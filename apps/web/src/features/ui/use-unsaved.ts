import {
  createContext,
  useContext,
  useEffect,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";

/** How many forms in a sheet hold something unsaved; outside a sheet nobody asks. */
export const Unsaved = createContext<Dispatch<SetStateAction<number>>>(() => undefined);

/** Tells the sheet around a form whether closing it now would lose what was written. */
export function useUnsaved(changed: boolean) {
  const setCount = useContext(Unsaved);
  useEffect(() => {
    if (!changed) return undefined;
    setCount((count) => count + 1);
    return () => setCount((count) => count - 1);
  }, [changed, setCount]);
}

/** The same for a form whose fields are not what they were when it opened. */
export function useUnsavedFields(fields: unknown) {
  const now = JSON.stringify(fields);
  const [before] = useState(now);
  useUnsaved(now !== before);
}
