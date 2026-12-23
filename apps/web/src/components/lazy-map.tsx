import { lazy, Suspense } from "react";
import type { MapProps } from "./map";
import { cn, Skel } from "./ui";
const View = lazy(() => import("./map"));
/** The map library is large, so it loads only on screens that show a map. */
export const LazyMap = (p: MapProps) => <Suspense fallback={<div className={cn("relative", p.className)}><Skel className="absolute inset-0 h-full rounded-none" /></div>}><View {...p} /></Suspense>;
