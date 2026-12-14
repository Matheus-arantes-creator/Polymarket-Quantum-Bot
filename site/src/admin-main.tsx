import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AdminPage } from "./components/AdminPage";
import { I18nProvider } from "./i18n";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("missing root");

createRoot(root).render(
  <StrictMode>
    <I18nProvider>
      <AdminPage />
    </I18nProvider>
  </StrictMode>,
);
