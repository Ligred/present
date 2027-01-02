import type { OwnWishlist } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { useMe } from "../../api/me.js";
import { Screen } from "../shell/screen.js";
import { softButton } from "../ui/buttons.js";
import { Sheet } from "../ui/sheet.js";
import { useAudienceWords } from "./audience-words.js";
import { EmptyList } from "./empty-list.js";
import { ItemGrid } from "./item-grid.js";
import { EditAudience, ListMenu } from "./list-menu.js";
import { NewItem } from "./new-item.js";
import { OwnItem } from "./own-item.js";
import { ShareList } from "./share-list.js";

export function OwnList({ list }: { list: OwnWishlist }) {
  const { t } = useTranslation();
  const words = useAudienceWords();
  const me = useMe();

  return (
    <Screen
      title={list.title}
      width="wishes"
      back={{ to: "/lists" }}
      action={<ListMenu list={list} />}
    >
      {list.description && (
        <p className="mb-4 break-words whitespace-pre-line text-muted">{list.description}</p>
      )}
      <div className="mb-3 flex flex-wrap gap-2">
        <Sheet
          trigger={words(list.audience)}
          className={`${softButton} text-left break-words`}
          title={t("audience.title")}
        >
          {(close) => <EditAudience list={list} close={close} />}
        </Sheet>
        {me.data && !me.data.isGuest && (
          <Sheet trigger={t("share.trigger")} className={softButton} title={t("share.title")}>
            {() => <ShareList list={list} />}
          </Sheet>
        )}
      </div>
      <p className="mb-5 text-small text-muted">{t("list.surprise")}</p>
      {list.items.length ? (
        <ItemGrid items={list.items}>{(item) => <OwnItem list={list} item={item} />}</ItemGrid>
      ) : (
        <EmptyList title={t("list.empty")} body={t("list.emptyHint")} />
      )}
      <div className="mt-6 text-center">
        <NewItem trigger={t("item.addTo")} className={softButton} listId={list.id} />
      </div>
    </Screen>
  );
}
