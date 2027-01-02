import { expect, test, type Page } from "@playwright/test";
import { button, expectNoSidewaysScroll, expectNoViolations, heading, picture } from "./people.js";

// #21: the pictures of the entry screens beside the text in a window, above it where it is narrow.

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });

const mosaic = (page: Page) => page.locator("main > [aria-hidden]");
const welcome = "Вішлісти, які не псують сюрприз";

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    test("the entry screens at every width", async ({ page }) => {
      for (const width of [360, 834, 1280, 1600]) {
        const isWindow = width >= 1024;
        await page.setViewportSize({ width, height: 800 });
        await page.goto("/welcome");
        await expect(heading(page, welcome)).toBeVisible();
        // every picture came, and none is left empty
        const empty = () =>
          mosaic(page)
            .locator("img")
            .evaluateAll(
              (all) => all.filter((each) => !(each as HTMLImageElement).naturalWidth).length,
            );
        await expect(mosaic(page).locator("img")).toHaveCount(9);
        await expect.poll(empty).toBe(0);
        expect(await mosaic(page).boundingBox()).toMatchObject(
          isWindow ? { x: 0, y: 0, width: 680, height: 800 } : { x: 0, y: 0, width },
        );
        await expectNoSidewaysScroll(page);
        await expectNoViolations(page);
        await picture(page, `entry-welcome-${width}-${colorScheme}`);

        await button(page, "Увійти з поштою").click();
        await expect(heading(page, "З поверненням")).toBeFocused();
        if (isWindow) {
          expect(await mosaic(page).boundingBox()).toMatchObject({ width: 560, height: 800 });
        } else await expect(mosaic(page)).toBeHidden();
        const email = await page.getByLabel("Пошта").boundingBox();
        expect(email?.width).toBe(Math.min(400, width - 40));
        await expectNoSidewaysScroll(page);
        await expectNoViolations(page);
        await picture(page, `entry-sign-in-${width}-${colorScheme}`);
      }
    });
  });
}
