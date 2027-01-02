const reachable = "a[href],button:not(:disabled),input,select,textarea,[tabindex='0']";

/** Lets a keyboard scroll a region with nothing to press in it. Safari does not do that itself. */
export function reachByKeys(region: HTMLElement | null) {
  if (!region) return;
  const look = () => {
    region.removeAttribute("tabindex");
    if (region.scrollHeight > region.clientHeight && !region.querySelector(reachable))
      region.tabIndex = 0;
  };
  const sizes = new ResizeObserver(look);
  for (const each of [region, ...region.children]) sizes.observe(each);
  return () => sizes.disconnect();
}
