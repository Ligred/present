ALTER TABLE "group_invites" DROP CONSTRAINT "group_invites_tokenHash_unique";--> statement-breakpoint
ALTER TABLE "wishlists" DROP CONSTRAINT "wishlists_shareTokenHash_unique";--> statement-breakpoint
ALTER TABLE "events" DROP CONSTRAINT "events_group_id_groups_id_fk";
--> statement-breakpoint
ALTER TABLE "gift_pools" DROP CONSTRAINT "gift_pools_group_id_groups_id_fk";
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gift_pools" ADD CONSTRAINT "gift_pools_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_invites" ADD CONSTRAINT "group_invites_token_hash_unique" UNIQUE("token_hash");--> statement-breakpoint
ALTER TABLE "wishlists" ADD CONSTRAINT "wishlists_share_token_hash_unique" UNIQUE("share_token_hash");--> statement-breakpoint
ALTER TABLE "group_invites" ADD CONSTRAINT "group_invites_max_uses" CHECK ("group_invites"."max_uses" >= 1);