import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import {
  Drawer,
  DrawerBackdrop,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger,
} from "@ui-sdk/react/drawer";
import {
  createContext,
  useContext,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
  type Ref,
} from "react";
import { useTranslation } from "react-i18next";
import { useIsAsleep } from "../../api/query-client.js";
import { useSilence } from "../../toast.js";
import { Icon } from "../shell/icons.js";
import { useOnline } from "../shell/use-online.js";
import { iconButton } from "./buttons.js";
import { reachByKeys } from "./reach-by-keys.js";
import { Confirm } from "./confirm.js";
import { fadingScrim, scrim } from "./scrim.js";
import { SheetFoot } from "./sheet-footer.js";
import { Unsaved } from "./use-unsaved.js";
import { useWide } from "./use-wide.js";

interface Parts {
  Root: ComponentType<{
    open: boolean;
    onOpenChange: (open: boolean) => void;
    dismissible: boolean;
    onDismissAttempt: () => void;
    container: HTMLElement | null;
    children: ReactNode;
  }>;
  Trigger: ComponentType<Omit<ComponentProps<"button">, "value" | "defaultValue" | "onChange">>;
  Backdrop: ComponentType<{ className: string }>;
  Content: ComponentType<{ className: string; initialFocus: "content"; children: ReactNode }>;
  Title: ComponentType<{ className: string; children: ReactNode }>;
}

// about 380 and 220 ms
const slidingUp = { response: 0.26 };
const slidingDown = { response: 0.15 };

const bottomSheet: Parts = {
  // the driver that leaves a swipe inside the form to the form
  Root: (props) => (
    <Drawer driver="pointer" physics={props.open ? slidingUp : slidingDown} {...props} />
  ),
  Trigger: DrawerTrigger,
  Backdrop: DrawerBackdrop,
  Content: DrawerContent,
  Title: DrawerTitle,
};

const centredWindow: Parts = {
  Root: Dialog,
  Trigger: DialogTrigger,
  Backdrop: DialogBackdrop,
  Content: DialogContent,
  Title: DialogTitle,
};

const sizes = {
  form: "h-fit max-w-125",
  /** With the photo on the left. */
  photoForm: "h-fit max-w-200",
  wish: "h-135 max-w-220",
};

const panel = "raised flex flex-col outline-none [--sheet-end:calc(var(--gutter)_+_var(--safe))]";
// what is under its edge shows when it is pulled up too far
const bottomPanel = `${panel} relative max-h-[92%] w-full rounded-t-sheet [--gutter:max(1.25rem,env(safe-area-inset-left),env(safe-area-inset-right))] [--safe:env(safe-area-inset-bottom,0px)] after:absolute after:inset-x-0 after:top-full after:h-30 after:bg-bg`;
const windowPanel = `${panel} popping fixed inset-0 m-auto max-h-[min(46rem,calc(100dvh-3rem))] w-[calc(100%-3rem)] rounded-card shadow-window [--gutter:1.75rem] [--safe:0px]`;

/**
 * Where a sheet puts one that is opened from it: beside what scrolls in it, so that Enter in the
 * other does not send the form and a pull on the other is not taken for a swipe in the form.
 */
export const Above = createContext<HTMLElement | null>(null);

/** The same for a form on a page: a place that is hidden with the page when the app covers it. */
export const OverPage = createContext<HTMLElement | null>(null);
/** How a form in a sheet is opened: by its own button, or from somewhere else. */
export type Opener = Pick<
  ComponentProps<typeof Sheet>,
  "trigger" | "className" | "open" | "onClosed"
>;

/** A sheet at the bottom of a phone, a window in the middle of a wide screen. */
export function Sheet({
  trigger,
  triggerLabel,
  triggerRef,
  describedBy,
  className,
  title,
  size = "form",
  open: opened,
  onClosed,
  children,
}: {
  /** The button that opens it; without one, `open` does. */
  trigger?: ReactNode;
  triggerLabel?: string;
  triggerRef?: Ref<HTMLButtonElement> | undefined;
  /** The id of what is wrong with the field that the button is. */
  describedBy?: string | undefined;
  className?: string;
  title: string;
  size?: keyof typeof sizes;
  open?: boolean;
  onClosed?: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const { t } = useTranslation();
  const [pressed, setPressed] = useState(false);
  const open = opened ?? pressed;
  useSilence(open);
  const [unsaved, setUnsaved] = useState(0);
  const [asking, setAsking] = useState(false);
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  const [above, setAbove] = useState<HTMLElement | null>(null);
  const container = useContext(Above);
  const wide = useWide();
  // an open one stays what it is when a tablet is turned, so nothing in it is lost
  const [isWindow, setIsWindow] = useState(wide);
  if (!open && isWindow !== wide) setIsWindow(wide);
  const { Root, Trigger, Backdrop, Content, Title } = isWindow ? centredWindow : bottomSheet;
  const online = useOnline();
  const asleep = useIsAsleep();
  // hidden behind the word on the connection, it must not take a tap there for a wish to close it
  const shown = online && !asleep;

  const change = (next: boolean) => {
    setPressed(next);
    if (!next) onClosed?.();
  };
  const close = () => change(false);

  return (
    <Root
      open={open}
      onOpenChange={change}
      dismissible={shown && !unsaved}
      onDismissAttempt={() => setAsking(shown)}
      container={container}
    >
      {trigger && (
        <Trigger
          ref={triggerRef}
          className={className}
          aria-label={triggerLabel}
          aria-describedby={describedBy}
        >
          {trigger}
        </Trigger>
      )}
      <Backdrop className={isWindow ? fadingScrim : scrim} />
      <Content
        // and not the field: that would bring up the keyboard of a phone over half of the form
        initialFocus="content"
        className={`group/sheet ${isWindow ? `${windowPanel} ${sizes[size]}` : bottomPanel}`}
      >
        {!isWindow && (
          <span
            aria-hidden="true"
            className="mx-auto mt-3 h-1.25 w-10 shrink-0 rounded-pill bg-line"
          />
        )}
        <div className="flex shrink-0 items-center justify-between gap-3 px-(--gutter) pt-3 pb-3">
          <Title className="min-w-0 text-sheet font-extrabold tracking-tight break-words">
            {title}
          </Title>
          <button
            type="button"
            aria-label={t("common.close")}
            className={iconButton}
            onClick={() => (unsaved ? setAsking(true) : close())}
          >
            <Icon name="close" />
          </button>
        </div>
        <div
          ref={reachByKeys}
          data-drawer-no-drag
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-(--gutter)"
        >
          <div className="pt-1.5 pb-(--sheet-end) group-has-data-sheet-footer/sheet:pb-3">
            <SheetFoot value={foot}>
              <Above value={above}>
                <Unsaved value={setUnsaved}>{children(close)}</Unsaved>
              </Above>
            </SheetFoot>
          </div>
          <Confirm
            open={asking}
            onClosed={() => setAsking(false)}
            title={t("common.discardQuestion")}
            action={t("common.discard")}
            back={t("common.keep")}
            onConfirm={close}
          />
        </div>
        <div ref={setFoot} data-drawer-no-drag className="shrink-0" />
        <div ref={setAbove} />
      </Content>
    </Root>
  );
}
