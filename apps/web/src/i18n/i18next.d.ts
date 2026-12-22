import type { Translation } from "./uk.js";

declare module "i18next" {
  interface CustomTypeOptions {
    resources: { translation: Translation };
  }
}
