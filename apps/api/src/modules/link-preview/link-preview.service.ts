import { Injectable, UnprocessableEntityException } from "@nestjs/common";
import { previewLinkSchema, type LinkPreview, type Me } from "@present/contracts";
import { forbidden, parseBody, tooMany } from "../../http.js";
import { canPreviewLinks } from "../access/list-rules.js";
import { RateLimiter } from "../access/rate-limiter.js";
import { PageReader } from "./page-reader.js";
import { productFacts } from "./product-facts.js";

const calls = 20;
const window = 10 * 60 * 1000;

/** One answer for refused, slow, missing and empty pages, so a link tells nothing (FR-030). */
const unavailable = () =>
  new UnprocessableEntityException({
    code: "PREVIEW_UNAVAILABLE",
    message: "This page cannot be read",
  });

@Injectable()
export class LinkPreviewService {
  constructor(
    private readonly limiter: RateLimiter,
    private readonly pages: PageReader,
  ) {}

  async preview(me: Me, body: unknown): Promise<LinkPreview> {
    if (!canPreviewLinks(me)) throw forbidden();
    const { url } = parseBody(previewLinkSchema, body);
    if (!(await this.limiter.hit(`link-preview:${me.id}`, calls, window))) throw tooMany();
    const page = await this.pages.read(url);
    const facts = page && productFacts(page.html, page.url);
    if (!facts || !(facts.title ?? facts.imageUrl ?? facts.price)) throw unavailable();
    return facts;
  }
}
