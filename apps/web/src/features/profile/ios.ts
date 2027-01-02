/** Other browsers of an iPhone; they call themselves Safari too, and their menus are not its. */
const others = /(Cri|Fxi|Edgi|OPi)OS|OPT\/|GSA\/|Ddg\/|DuckDuckGo|YaBrowser/;

/**
 * Where Safari on an iPhone or an iPad has the button that the app is added to the home screen
 * from; nothing in any other browser.
 */
export function shareButtonAt({
  userAgent,
  maxTouchPoints,
}: Pick<Navigator, "userAgent" | "maxTouchPoints">): "atBottom" | "atTop" | undefined {
  // a page inside another app is not Safari and does not say that it is one
  if (!/Version\/.*Safari\//.test(userAgent) || others.test(userAgent)) return undefined;
  if (/iPhone|iPod/.test(userAgent)) return "atBottom";
  // iPadOS calls itself a Mac; unlike a Mac it has a touch screen
  const isTablet =
    userAgent.includes("iPad") || (userAgent.includes("Macintosh") && maxTouchPoints > 1);
  return isTablet ? "atTop" : undefined;
}
