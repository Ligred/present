import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

/** A part of a screen that shows some of something, with the way to all of it. */
export function Section({
  id,
  title,
  all,
  children,
}: {
  id: string;
  title: string;
  all: { to: "/events" | "/gifting" | "/people"; label: string };
  children: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <section aria-labelledby={id} className="mb-6">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h2 id={id} className="text-title font-extrabold">
          {title}
        </h2>
        <Link
          to={all.to}
          aria-label={all.label}
          className="flex min-h-11 min-w-11 items-center justify-center font-bold underline underline-offset-4"
        >
          {t("common.all")}
        </Link>
      </div>
      {children}
    </section>
  );
}
