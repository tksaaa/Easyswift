import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { ApiErr } from "./lib/api";
import { LangProvider } from "./lib/i18n";
import { Boot, Crash, Toaster } from "./components/ui";
import "./styles.css";

const Office = lazy(() => import("./office")), Team = lazy(() => import("./team/app"));
const client = new QueryClient({ defaultOptions: { queries: { staleTime: 10_000, retry: (n, e) => n < 2 && !(e instanceof ApiErr && e.status > 0 && e.status < 500), refetchOnWindowFocus: true }, mutations: { retry: false, networkMode: "always" /* fail at once without a connection, so the person sees it and can retry */ } } });
const isTeam = location.pathname === "/team" || location.pathname.startsWith("/team/");

createRoot(document.getElementById("root")!).render(
  <StrictMode><QueryClientProvider client={client}><LangProvider><Crash><Suspense fallback={<Boot />}>{isTeam ? <Team /> : <Office />}</Suspense></Crash><Toaster /></LangProvider></QueryClientProvider></StrictMode>,
);
