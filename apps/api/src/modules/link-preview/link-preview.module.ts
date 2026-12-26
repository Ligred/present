import { Module } from "@nestjs/common";
import { RateLimitModule } from "../access/rate-limit.module.js";
import { LinkPreviewController } from "./link-preview.controller.js";
import { LinkPreviewService } from "./link-preview.service.js";
import { internet, NETWORK, PageReader } from "./page-reader.js";

@Module({
  imports: [RateLimitModule],
  controllers: [LinkPreviewController],
  providers: [LinkPreviewService, PageReader, { provide: NETWORK, useFactory: internet }],
})
export class LinkPreviewModule {}
