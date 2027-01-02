const [base, least, most] = [36, 1, 26];
const lastCode = 0x10ffff;

/** One part of a host from the form browsers keep it in (RFC 3492); nothing for a broken one. */
function decode(part: string): string | undefined {
  const cut = part.lastIndexOf("-");
  const letters = part.slice(0, Math.max(cut, 0)).split("");
  let [code, bias, sum] = [128, 72, 0];
  for (let at = cut + 1; at < part.length;) {
    const before = sum;
    for (let weight = 1, k = base; ; k += base) {
      // a to z are 0 to 25, and the digits follow
      if (at >= part.length) return undefined;
      const digit = (Number.parseInt(part.charAt(at++), base) + 26) % base;
      const limit = Math.min(Math.max(k - bias, least), most);
      sum += digit * weight;
      if (digit < limit) break;
      weight *= base - limit;
    }
    const length = letters.length + 1;
    bias = adapt(sum - before, length, before === 0);
    code += Math.floor(sum / length);
    if (code > lastCode) return undefined;
    sum %= length;
    letters.splice(sum++, 0, String.fromCodePoint(code));
  }
  return letters.join("");
}

function adapt(step: number, length: number, isFirst: boolean): number {
  let delta = Math.floor(step / (isFirst ? 700 : 2));
  delta += Math.floor(delta / length);
  let bias = 0;
  for (; delta > ((base - least) * most) / 2; bias += base) {
    delta = Math.floor(delta / (base - least));
  }
  return bias + Math.floor((base * delta) / (delta + 38));
}

const isCyrillic = (text: string) => /^[\p{Script=Cyrillic}\d-]+$/u.test(text);
/** Of letters that all look like Latin ones, as a fake of a known shop would be. */
const isLookAlike = (text: string) => /^[асԁеһіјӏорԛѕԝхуъьҽпгѵѡ\d-]+$/.test(text);

/** A host as people write it; one that only imitates a Latin name stays in its odd form. */
export const readableHost = (host: string): string =>
  host.replace(/(?<=^|\.)xn--([a-z\d-]+)/g, (kept, part: string) => {
    const text = decode(part);
    return text && isCyrillic(text) && !isLookAlike(text) ? text : kept;
  });
