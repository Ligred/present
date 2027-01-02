import type { OwnWishlist } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { useMe } from "../../api/me.js";
import { primaryButton } from "../auth/field.js";
import { Icon } from "../shell/icons.js";
import { Screen } from "../shell/screen.js";
import { Banner } from "../ui/banner.js";
import { iconButton, linkButton, softButton } from "../ui/buttons.js";
import { Sheet } from "../ui/sheet.js";
import { useAudienceWords } from "./audience-words.js";
import { EmptyList } from "./empty-list.js";
import { ItemGrid } from "./item-grid.js";
import { EditAudience, ListMenu } from "./list-menu.js";
import { useIsNew } from "./made-list.js";
import { NewItem } from "./new-item.js";
import { OwnItem } from "./own-item.js";
import { ShareList } from "./share-list.js";

/** How "Add a wish" looks: what to do first, the way out of an empty list, or one more wish. */
const adding = {
  new: [primaryButton, "mt-3 max-w-105 space-y-3"],
  empty: [linkButton, "-mt-7 text-center"],
  filled: [softButton, "mt-6 text-center"],
} as const;

export function OwnList({ list }: { list: OwnWishlist }) {
  const { t } = useTranslation();
  const isGuest = useMe().data?.isGuest;
  const isNew = useIsNew(list);
  const state = isNew ? "new" : list.items.length ? "filled" : "empty";
  const [button, place] = adding[state];

  return (
    <Screen
      title={list.title}
      width="wishes"
      back={{ to: "/lists" }}
      action={
        <span className="flex gap-2">
          <Share list={list} />
          <ListMenu list={list} />
        </span>
      }
    >
      {list.description && (
        <p className="mb-4 break-words whitespace-pre-line text-muted">{list.description}</p>
      )}
      <AudiencePill list={list} />
      {state === "new" && (
        <Banner tone="ok" icon="check" role="status">
          {t(isGuest === false ? "list.ready" : "list.readyGuest")}
        </Banner>
      )}
      {state === "empty" && (
        <EmptyList
          title={t("list.empty")}
          body={t(isGuest === false ? "list.emptyHintLink" : "list.emptyHint")}
        />
      )}
      {state === "filled" && (
        <>
          <p className="mb-5 text-small text-muted">{t("list.surprise")}</p>
          <ItemGrid items={list.items}>{(item) => <OwnItem list={list} item={item} />}</ItemGrid>
        </>
      )}
      {/* one in every state, so that a half-written wish stays when the list changes under it */}
      <div className={place}>
        <NewItem trigger={t("item.addTo")} className={button} listId={list.id} />
        {state === "new" && <Share list={list} inWords />}
      </div>
    </Screen>
  );
}

function AudiencePill({ list }: { list: OwnWishlist }) {
  const { t } = useTranslation();
  const words = useAudienceWords();

  return (
    <Sheet
      trigger={
        <>
          <Icon name="eye" />
          <span className="min-w-0 break-words">{words(list.audience)}</span>
          <Icon name="down" />
        </>
      }
      // a pill while the words take one line
      className="mb-4 flex min-h-11 max-w-full items-center gap-2 rounded-[1.375rem] bg-soft px-4 py-2 text-left text-small font-extrabold hover:brightness-95"
      title={t("audience.question")}
    >
      {(close) => <EditAudience list={list} close={close} />}
    </Sheet>
  );
}

/** Opens the link of the list; a guest has none (US8.4). */
function Share({ list, inWords = false }: { list: OwnWishlist; inWords?: boolean }) {
  const { t } = useTranslation();
  const me = useMe();
  if (!me.data || me.data.isGuest) return null;
  const button = inWords
    ? { trigger: t("share.list"), className: `${softButton} min-h-12 w-full` }
    : {
        trigger: <Icon name="share" />,
        triggerLabel: t("share.trigger"),
        className: iconButton,
      };

  return (
    <Sheet {...button} title={t("share.title")}>
      {() => <ShareList list={list} />}
    </Sheet>
  );
}
