import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../shell/icons.js";
import { iconButton } from "./buttons.js";
import { reachByKeys } from "./reach-by-keys.js";

const scrolling = "min-h-0 flex-1 overflow-y-auto overscroll-contain";

interface Parts {
  title: ReactNode;
  onClose: () => void;
  /** Stays under what scrolls. */
  foot: ReactNode;
  children: ReactNode;
}

interface PhotoParts extends Parts {
  photo: ReactNode;
}

/** How the parts of a sheet stand: with a photo, and in a window, not as in a plain one. */
export function SheetFrame({
  photo,
  isWindow,
  ...parts
}: Parts & { photo: ReactNode; isWindow: boolean }) {
  if (!photo) return <Plain grip={!isWindow} {...parts} />;
  return isWindow ? (
    <PhotoBeside photo={photo} {...parts} />
  ) : (
    <PhotoOver photo={photo} {...parts} />
  );
}

const Grip = ({ className }: { className: string }) => (
  <span aria-hidden="true" className={`h-1.25 w-10 shrink-0 rounded-pill ${className}`} />
);

const crossOnPhoto =
  "flex size-11 items-center justify-center rounded-pill bg-badge text-on-badge hover:brightness-95";

function Cross({ onPhoto = false, onClick }: { onPhoto?: boolean; onClick: () => void }) {
  const { t } = useTranslation();

  return (
    <button
      type="button"
      aria-label={t("common.close")}
      className={onPhoto ? crossOnPhoto : iconButton}
      onClick={onClick}
    >
      <Icon name="close" />
    </button>
  );
}

/** The title and the cross over what scrolls. */
function Plain({ title, onClose, foot, children, grip }: Parts & { grip: boolean }) {
  return (
    <>
      {grip && <Grip className="mx-auto mt-3 bg-line" />}
      <div className="flex shrink-0 items-center justify-between gap-3 px-(--gutter) pt-3 pb-3">
        {title}
        <Cross onClick={onClose} />
      </div>
      <div ref={reachByKeys} data-drawer-no-drag className={`${scrolling} px-(--gutter)`}>
        <div className="pt-1.5">{children}</div>
      </div>
      {foot}
    </>
  );
}

/** A photo over the whole width, which scrolls away with the rest and by which a sheet is pulled. */
function PhotoOver({ photo, title, onClose, foot, children }: PhotoParts) {
  return (
    <>
      <Grip className="absolute inset-x-0 top-1.5 z-1 mx-auto bg-white/85" />
      <div className="absolute top-3.5 right-[max(0.875rem,env(safe-area-inset-right))] z-1">
        <Cross onPhoto onClick={onClose} />
      </div>
      <div ref={reachByKeys} className={`${scrolling} rounded-t-sheet`}>
        {/* on a small phone less of it, so that the first button is seen under it */}
        <div className="h-[clamp(8rem,100dvh-26rem,20.625rem)]">{photo}</div>
        <div data-drawer-no-drag className="px-(--gutter) pt-4.5">
          <div className="mb-3">{title}</div>
          {children}
        </div>
      </div>
      {foot}
    </>
  );
}

/** A photo as the left half of a window; what is on the right scrolls under the cross. */
function PhotoBeside({ photo, title, onClose, foot, children }: PhotoParts) {
  return (
    <>
      <div className="w-115 shrink-0 overflow-hidden rounded-l-card">{photo}</div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 justify-end p-4 pb-1">
          <Cross onClick={onClose} />
        </div>
        <div ref={reachByKeys} className={`${scrolling} px-(--gutter)`}>
          <div className="mb-3">{title}</div>
          {children}
        </div>
        {foot}
      </div>
    </>
  );
}
