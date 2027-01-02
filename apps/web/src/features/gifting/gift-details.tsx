import type { Claim, Gift } from "@present/contracts";
import { useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useClaim } from "../../api/gifts.js";
import type { Action, Outside } from "../ui/action-face.js";
import { ActionRows } from "../ui/action-rows.js";
import { Banner } from "../ui/banner.js";
import { Failure } from "../ui/failure.js";
import { ItemFacts } from "../wishlists/item-details.js";
import { shopName } from "../wishlists/item-values.js";
import { ClaimDone, sayReleased } from "./claim-done.js";
import { GiftFor, isGiven } from "./gift-words.js";
import { NameSwitch, Overbooked, Pieces, toPut } from "./giving.js";

/** What a person can do with a gift of theirs, in its sheet. */
export function GiftDetails({
  gift,
  onGone,
  close,
}: {
  gift: Gift;
  onGone: (gone: boolean) => void;
  close: () => void;
}) {
  const { t } = useTranslation();
  const { change, done, ...actions } = useClaim(gift.itemId, gift.claim, onGone, () => {
    close();
    sayReleased(gift.claim, gift.state !== "removed");
  });
  const { claim, save } = actions;
  const rows = useRows(gift, actions);

  return (
    <>
      <p className="mb-3 text-small break-words text-muted">
        <GiftFor gift={gift} />
      </p>
      <Failure error={change.error} />
      <ClaimDone done={done} />
      {gift.state === "listed" ? (
        <>
          <ItemFacts item={gift} />
          <Overbooked claim={claim} wanted={gift.wanted} owner={gift.owner.displayName} />
        </>
      ) : (
        <Ended gift={gift} />
      )}
      {claim.status === "bought" && (
        <Banner tone="ok" icon="check">
          {gift.state === "listed"
            ? t("claim.mine.bought", { name: gift.owner.displayName })
            : t("claim.bought")}
        </Banner>
      )}
      {/* whatever is done here, the sheet stays and shows how the gift stands now */}
      <div className="my-2">
        <ActionRows actions={rows} done={stay} />
      </div>
      {gift.state === "listed" && (
        <div className="space-y-2.5">
          <Pieces {...actions} max={gift.claim.quantity + gift.left} />
          <NameSwitch
            owner={gift.owner.displayName}
            checked={claim.showName}
            onChange={(showName) => save({ ...toPut(claim), showName })}
          />
        </div>
      )}
    </>
  );
}

const stay = () => undefined;

/** Why there is nothing left of a wish but its name. */
function Ended({ gift }: { gift: Exclude<Gift, { state: "listed" }> }) {
  const { t } = useTranslation();

  return (
    <div className="mb-2">
      <Banner tone="warning" icon={gift.state === "closed" ? "lock" : "warning"}>
        {t(isGiven(gift) ? "gifting.givenHint" : `gifting.${gift.state}Hint`)}
      </Banner>
    </div>
  );
}

type Actions = Pick<ReturnType<typeof useClaim<Claim>>, "claim" | "busy" | "save">;

function useRows(gift: Gift, { claim, busy, save }: Actions): (Action | Outside)[] {
  const { t } = useTranslation();
  const router = useRouter();
  const isBought = claim.status === "bought";
  const mark: Action = {
    icon: "check",
    label: t(isBought ? "claim.notBought" : "gifting.bought"),
    main: !isBought,
    // it says something else at once, so a second press would take it back
    run: () => busy || save({ ...toPut(claim), status: isBought ? "reserved" : "bought" }),
  };
  const letGo = () => save(null);
  if (gift.state !== "listed") {
    const forget: Action = {
      icon: "trash",
      label: t("gifting.forget"),
      danger: true,
      question: {
        title: t(`gifting.forgetQuestion.${gift.state}`, { title: gift.title }),
        body: gift.state === "closed" ? t("gifting.forgetQuestion.becomesFree") : undefined,
        action: t("gifting.forget"),
      },
      run: letGo,
    };
    return gift.state === "removed" ? [mark, forget] : [forget];
  }
  const { url, list } = gift;
  return [
    mark,
    ...(url
      ? [
          {
            icon: "external" as const,
            label: t("item.inShop"),
            hint: shopName(url),
            href: url,
          },
        ]
      : []),
    {
      icon: "lists",
      label: t("pool.toList"),
      hint: list.title,
      run: () => void router.navigate({ to: "/lists/$listId", params: { listId: list.id } }),
    },
    {
      icon: "close",
      label: t("claim.cancel"),
      danger: true,
      question: {
        title: t("claim.cancelQuestion.title"),
        body: claim.overbooked ? undefined : t("claim.cancelQuestion.body"),
        action: t("claim.release"),
      },
      run: letGo,
    },
  ];
}
