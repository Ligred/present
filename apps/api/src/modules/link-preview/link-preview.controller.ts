import { Body, Controller, HttpCode, Post } from "@nestjs/common";
import type { LinkPreview, Me } from "@present/contracts";
import { CurrentUser } from "../auth/decorators.js";
import { LinkPreviewService } from "./link-preview.service.js";

@Controller("link-preview")
export class LinkPreviewController {
  constructor(private readonly previews: LinkPreviewService) {}

  @Post()
  @HttpCode(200)
  preview(@CurrentUser() me: Me, @Body() body: unknown): Promise<LinkPreview> {
    return this.previews.preview(me, body);
  }
}
