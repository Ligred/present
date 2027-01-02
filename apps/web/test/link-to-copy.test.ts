import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { copyLink, LinkToCopy } from "../src/features/ui/link-to-copy.js";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
afterEach(() => void vi.unstubAllGlobals());

const copy = async (clipboard?: { writeText: () => Promise<void> }) => {
  vi.stubGlobal("navigator", { clipboard });
  const select = vi.fn();
  return {
    result: await copyLink("https://app.test/invite#x", { focus: () => undefined, select }),
    select,
  };
};

describe("copying a link (#45)", () => {
  it("says that it is copied", async () => {
    const { result, select } = await copy({ writeText: async () => undefined });
    expect(result).toBe("copied");
    expect(select).not.toHaveBeenCalled();
  });

  it.each([
    ["is refused", { writeText: () => Promise.reject(new DOMException("", "NotAllowedError")) }],
    ["is not there", undefined],
  ])("selects the link to copy by hand when the clipboard %s", async (_name, clipboard) => {
    const { result, select } = await copy(clipboard);
    expect(result).toBe("byHand");
    expect(select).toHaveBeenCalledOnce();
  });
});

it("offers the phone's own list of chats where there is one (#45)", () => {
  const shown = () => renderToStaticMarkup(createElement(LinkToCopy, { url: "https://app.test/" }));
  vi.stubGlobal("navigator", {});
  expect(shown()).not.toContain("link.share");
  vi.stubGlobal("navigator", { share: async () => undefined });
  expect(shown()).toContain("link.share");
});
