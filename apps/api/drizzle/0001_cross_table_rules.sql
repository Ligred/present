-- Rules from data-model.md that a CHECK constraint cannot express.
-- Each raises a check violation under a stable name, like any other constraint.

CREATE FUNCTION public.profiles_guest_one_way() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.is_guest AND NOT OLD.is_guest THEN
    RAISE check_violation USING CONSTRAINT = 'profiles_guest_one_way',
      MESSAGE = 'a full account cannot become a guest';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER profiles_guest_one_way BEFORE UPDATE OF is_guest ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_guest_one_way();
--> statement-breakpoint
CREATE FUNCTION public.group_members_guest_is_member() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.role <> 'member' AND EXISTS (
    SELECT 1 FROM public.profiles WHERE id = NEW.user_id AND is_guest
  ) THEN
    RAISE check_violation USING CONSTRAINT = 'group_members_guest_is_member',
      MESSAGE = 'a guest is always a plain member';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER group_members_guest_is_member BEFORE INSERT OR UPDATE ON public.group_members
  FOR EACH ROW EXECUTE FUNCTION public.group_members_guest_is_member();
--> statement-breakpoint
CREATE FUNCTION public.pool_members_not_recipient() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.gift_pools WHERE id = NEW.pool_id AND recipient_id = NEW.user_id
  ) THEN
    RAISE check_violation USING CONSTRAINT = 'pool_members_not_recipient',
      MESSAGE = 'the recipient cannot be a pool member';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER pool_members_not_recipient BEFORE INSERT OR UPDATE ON public.pool_members
  FOR EACH ROW EXECUTE FUNCTION public.pool_members_not_recipient();
--> statement-breakpoint
CREATE FUNCTION public.gift_pools_recipient_rules() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.item_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.items i
    JOIN public.wishlists w ON w.id = i.wishlist_id
    WHERE i.id = NEW.item_id AND w.owner_id = NEW.recipient_id
  ) THEN
    RAISE check_violation USING CONSTRAINT = 'gift_pools_recipient_owns_item',
      MESSAGE = 'the recipient must own the item';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.pool_members WHERE pool_id = NEW.id AND user_id = NEW.recipient_id
  ) THEN
    RAISE check_violation USING CONSTRAINT = 'pool_members_not_recipient',
      MESSAGE = 'the recipient cannot be a pool member';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER gift_pools_recipient_rules BEFORE INSERT OR UPDATE OF recipient_id, item_id ON public.gift_pools
  FOR EACH ROW EXECUTE FUNCTION public.gift_pools_recipient_rules();
