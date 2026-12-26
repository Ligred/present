import { Module } from "@nestjs/common";
import { ClaimEndings } from "./claim-endings.js";
import { ClaimStates } from "./claim-states.js";

/** What lists and groups need from claims; it depends on neither of them. */
@Module({
  providers: [ClaimEndings, ClaimStates],
  exports: [ClaimEndings, ClaimStates],
})
export class ClaimsModule {}
