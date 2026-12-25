import { CircleCheck, RefreshCw, ShieldCheck, Smartphone } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { Btn, Load, Note } from "../components/ui";
import { api, ApiErr, useApi } from "../lib/api";
import { useI18n, type Key } from "../lib/i18n";
import { useSession } from "../lib/session";

type Ready = { state: "ready"; appId: string; configId: string; version: string };
type Status = Ready | { state: "setup" | "webhook" | "configured" };
type Facebook = {
  init: (options: object) => void;
  login: (cb: (r: { authResponse?: { code?: string } }) => void, options: object) => void;
};
const endpoint = "/whatsapp/connect";

// Both callbacks are required. The SDK can deliver the code before the asset event or vice versa.
function launch(fb: Facebook, config: Ready): Promise<void> {
  return new Promise((resolve, reject) => {
    let waba = "", code = "", nonce = "", done = false;
    const timeout = setTimeout(() => fail(), 15 * 60_000);
    const clean = () => { done = true; clearTimeout(timeout); window.removeEventListener("message", receive); };
    const fail = () => { if (!done) { clean(); reject(new Error("signup")); } };
    const finish = () => {
      if (done || !waba || !code || !nonce) return;
      clean();
      api.post(endpoint + "/finish", { nonce, code, waba }).then(() => resolve(), reject);
    };
    function receive(e: MessageEvent) {
      if (!["https://www.facebook.com", "https://web.facebook.com", "https://business.facebook.com"].includes(e.origin)) return;
      try {
        const message = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        if (message?.type !== "WA_EMBEDDED_SIGNUP") return;
        if (["ERROR", "CANCEL", "FINISH"].includes(message.event)) return fail();
        if (message.event !== "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING") return;
        waba = message.data?.waba_id;
        if (typeof waba !== "string" || !/^\d+$/.test(waba)) return fail();
        finish();
      } catch { /* Ignore unrelated message events. */ }
    }
    window.addEventListener("message", receive);
    // Keep the popup in the user's click handler, including on iOS.
    api.post<{ nonce: string }>(endpoint + "/start").then(r => { nonce = r.nonce; finish(); }, fail);
    try {
      fb.login(response => {
        code = response.authResponse?.code ?? "";
        if (code) finish(); else fail();
      }, {
        config_id: config.configId, response_type: "code", override_default_response_type: true,
        extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
      });
    } catch { fail(); }
  });
}

function Signup({ config, refresh }: { config: Ready; refresh: () => void }) {
  const i = useI18n(), [sdk, setSdk] = useState<Facebook>(), [busy, setBusy] = useState(false), [error, setError] = useState<Key>();
  useEffect(() => {
    const script = document.createElement("script");
    script.async = true; script.crossOrigin = "anonymous"; script.src = "https://connect.facebook.net/en_US/sdk.js";
    script.onerror = () => setError("linkwa.failed");
    script.onload = () => {
      const fb = (window as Window & { FB?: Facebook }).FB;
      if (!fb) return setError("linkwa.failed");
      try {
        fb.init({ appId: config.appId, autoLogAppEvents: false, xfbml: false, version: config.version });
        setSdk(fb);
      } catch { setError("linkwa.failed"); }
    };
    document.head.appendChild(script);
    return () => { script.onload = script.onerror = null; script.remove(); };
  }, [config.appId, config.version]);
  const connect = async () => {
    if (busy || !sdk) return;
    setBusy(true); setError(undefined);
    try { await launch(sdk, config); refresh(); }
    catch (e) { setError(e instanceof ApiErr && e.code === "whatsapp_number_mismatch" ? "linkwa.mismatch" : "linkwa.failed"); }
    finally { setBusy(false); }
  };
  return <>
    <Btn kind="primary" busy={busy} disabled={!sdk} onClick={connect}>{i.t(busy ? "linkwa.wait" : "linkwa.continue")}</Btn>
    {error && <Note tone="warn">{i.t(error)}</Note>}
  </>;
}

export default function WhatsAppConnect() {
  const i = useI18n(), session = useSession(), owner = session.user.roles.includes("owner");
  const q = useApi<Status>(owner ? endpoint : null, undefined, {
    refetchInterval: query => query.state.data?.state === "ready" ? 8000 : false,
  });
  if (!owner) return <main className="p-6">{i.t("linkwa.owner")}</main>;
  const link = new URL("/app/whatsapp/connect?phone=1", location.origin).href;
  const scanned = new URLSearchParams(location.search).has("phone");
  return <main className="mx-auto grid max-w-3xl gap-6 px-4 py-8 sm:py-16">
    <header className="flex items-center gap-3">
      <img width="52" height="52" src={i.rtl ? "/brand/logo-180.png" : "/api/public/brand/logo-en.png"} alt={i.t("brand")} />
      <h1 className="text-xl font-bold sm:text-2xl">{i.t("linkwa.title")}</h1>
    </header>
    <Load q={q}>{data => <section className="flex flex-wrap items-center gap-6 rounded-2xl border border-line bg-panel p-5 shadow-sm sm:p-8">
      <div className="grid min-w-0 flex-1 basis-72 gap-4">
        <div className="flex items-center gap-2 text-brand-ink">
          {data.state === "configured" ? <CircleCheck className="text-good" aria-hidden /> : <ShieldCheck aria-hidden />}
          <h2 role="status" className="text-lg">{i.t(`linkwa.${data.state}`)}</h2>
        </div>
        <bdi dir="ltr" className="justify-self-start text-xl font-semibold">{session.settings.whatsapp_phone}</bdi>
        <p className="text-mute">{i.t(`linkwa.${data.state}_info`)}</p>
        {(data.state === "webhook" || data.state === "setup") && <div className="grid gap-1 text-sm">
          <span>{i.t("linkwa.callback")}</span>
          <code dir="ltr" className="select-all rounded-lg bg-sunk p-3 [overflow-wrap:anywhere]">https://easyswift.online/api/webhooks/whatsapp</code>
        </div>}
        {data.state === "ready" && <Signup config={data} refresh={() => void q.refetch()} />}
        <Btn icon={<RefreshCw size={16} />} busy={q.isFetching} onClick={() => void q.refetch()}>{i.t("linkwa.refresh")}</Btn>
      </div>
      {!scanned && data.state !== "configured" && <aside className="mx-auto grid w-full max-w-60 justify-items-center gap-3 text-center">
        <h2 className="flex items-center gap-1.5"><Smartphone size={17} aria-hidden />{i.t("linkwa.scan")}</h2>
        <QRCodeSVG value={link} size={202} marginSize={4} level="M" role="img" title={i.t("linkwa.scan")} className="max-w-full rounded-xl border border-line" />
        <p className="text-sm text-mute">{i.t("linkwa.camera")}</p>
      </aside>}
    </section>}</Load>
    <a href="/app/whatsapp" className="lnk justify-self-start font-semibold">{i.t("nav.inbox")}</a>
  </main>;
}
