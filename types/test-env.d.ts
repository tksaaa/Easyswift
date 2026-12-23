/// <reference types="@cloudflare/vitest-plugin/types" />
import type { Env as WorkerEnv } from "../apps/worker/src/env";
declare global { namespace Cloudflare { interface Env extends WorkerEnv { RESTORE_DB: D1Database } } }
