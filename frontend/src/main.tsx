import { createRoot } from "react-dom/client";
import "./styles/global.css";
import App from "./App.tsx";
import { bootConfig } from "./lib/config/store";
import ErrorBoundary from "./components/errorBoundary";

bootConfig();

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
