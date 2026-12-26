import { z } from "zod";
import { webUrlSchema } from "./text.js";
import { priceSchema } from "./values.js";

/** `POST /link-preview`: the address of a product page. */
export const previewLinkSchema = z.strictObject({ url: webUrlSchema });

/** What the page says about the product, as far as it says it; something always is there. */
export const linkPreviewSchema = z.strictObject({
  title: z.string().nullable(),
  imageUrl: z.url().nullable(),
  price: priceSchema.nullable(),
});

export type LinkPreview = z.infer<typeof linkPreviewSchema>;
