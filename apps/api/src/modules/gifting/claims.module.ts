import { Module } from "@nestjs/common";
import { ClaimEndings } from "./claim-endings.js";
import { ClaimStates } from "./claim-states.js";
import { PoolStates } from "./pool-states.js";

/** What lists and groups need from claims and pools; it depends on neither of them. */
@Module({
  providers: [ClaimEndings, ClaimStates, PoolStates],
  exports: [ClaimEndings, ClaimStates, PoolStates],
})
export class ClaimsModule {}
