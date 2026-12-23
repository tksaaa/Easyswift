import { createContext, useContext, useEffect, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { FeatureFlag, Permission } from "@easyswift/shared/access";
import { ApiErr, useApi } from "./api";

export interface Session { user: { id: string; name: string; email: string; locale: "ar" | "en"; employee_id: string | null; must_change_password: number; roles: string[]; permissions: Permission[] }; flags: Record<FeatureFlag, boolean>; environment: string; settings: { map_style_url: string; map_attribution: string; payment_methods: string[]; whatsapp_phone: string; open_time: string; close_time: string } }
const Ctx = createContext<Session | null>(null);
export const useSession = () => useContext(Ctx)!;
export const useCan = () => { const s = useSession(); return (p: Permission) => s.user.permissions.includes(p); };
export const useFlag = (f: FeatureFlag) => useSession().flags[f];
export const useMe = () => { const qc = useQueryClient(), q = useApi<Session>("/auth/me", undefined, { staleTime: 60_000, retry: (n, e) => n < 2 && !(e instanceof ApiErr && e.status === 401) }); useEffect(() => { const h = () => { void qc.invalidateQueries({ queryKey: ["/auth/me"] }); }; addEventListener("es:session", h); return () => removeEventListener("es:session", h); }, [qc]); return q; };
export const SessionProvider = ({ value, children }: { value: Session; children: ReactNode }) => <Ctx value={value}>{children}</Ctx>;
