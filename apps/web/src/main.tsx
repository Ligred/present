import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { initI18n } from "./i18n/index.js";
import { router } from "./router.js";
import "./styles.css";
import { applyTheme, followSystemTheme, storedTheme } from "./theme.js";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root element");

applyTheme(storedTheme());
followSystemTheme();
await initI18n();

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
