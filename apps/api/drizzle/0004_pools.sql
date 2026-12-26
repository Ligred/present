ALTER TABLE "gift_pools" DROP CONSTRAINT "gift_pools_organizer_id_profiles_id_fk";
--> statement-breakpoint
ALTER TABLE "gift_pools" ALTER COLUMN "organizer_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "pool_members" ADD CONSTRAINT "pool_members_received_pledge" CHECK ("pool_members"."received_at" is null or "pool_members"."pledge_minor" is not null);--> statement-breakpoint
-- Checked at commit: a group is deleted first, and its pools are unbound as the last step.
ALTER TABLE "gift_pools" ALTER CONSTRAINT "gift_pools_group_id_groups_id_fk" DEFERRABLE INITIALLY DEFERRED;
