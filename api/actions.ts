// Função da Vercel: recebe {action, args} e roda a mesma ação do artifact,
// com o estado autoritativo guardado no Supabase (Postgres).
import { Actions, type RoomStore } from "../server/src/actions";
import type { GameState } from "../server/src/game";

declare const process: { env: Record<string, string | undefined> };
// Valores públicos do projeto (não são segredo): ficam no código pra
// simplificar a publicação. Variáveis de ambiente, se existirem, vencem.
// A única variável obrigatória na Vercel é a secreta service_role.
const DEFAULT_SUPABASE_URL = "https://xrmzvwbxnfsmmvsrnkdx.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_OaTofNRI918txCui75g4hA_WrJ1sl2d";
const SUPABASE_URL =
  process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? DEFAULT_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

function supabaseHeaders(): Record<string, string> {
  // Chaves novas do Supabase (sb_secret_...) não são JWT: vão só no header
  // apikey. Mandar também como Bearer faz o PostgREST tratar a chamada como
  // anon e negar a função. Só a chave legada (JWT eyJ...) vai no Bearer.
  const headers: Record<string, string> = {
    apikey: SERVICE_KEY,
    "Content-Type": "application/json",
  };
  if (SERVICE_KEY.startsWith("eyJ")) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  return headers;
}

async function rpc<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: supabaseHeaders(),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Supabase ${fn}: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

// Regra de armazenamento: sala só vive enquanto tem humano dentro.
// Quem sai pelo botão apaga na hora se era o último humano (leaveRoom);
// quem caiu/fechou o app sem sair não chama nada, então esta varredura
// (oportunista ao criar sala, no máximo 1x por hora por instância)
// apaga salas paradas há mais de 24h (ninguém voltou) e qualquer sala
// só de robôs parada há mais de 1h. Falha aqui nunca bloqueia o jogo.
let lastCleanupAt = 0;
async function cleanupAbandonedRooms(): Promise<void> {
  const now = Date.now();
  if (now - lastCleanupAt < 60 * 60 * 1000) return;
  lastCleanupAt = now;
  try {
    const url = new URL(`${SUPABASE_URL}/rest/v1/rooms`);
    url.searchParams.set("select", "code,state,updated_at");
    url.searchParams.set("updated_at", `lt.${new Date(now - 60 * 60 * 1000).toISOString()}`);
    url.searchParams.set("limit", "50");
    const res = await fetch(url, { headers: supabaseHeaders(), signal: AbortSignal.timeout(3000) });
    if (!res.ok) return;
    const stale = (await res.json()) as Array<{
      code: string;
      state: { players?: Array<{ isBot?: boolean }> } | null;
      updated_at: string;
    }>;
    for (const row of stale) {
      const botOnly = !row.state?.players?.some((pl) => !pl.isBot);
      const idleMs = now - new Date(row.updated_at).getTime();
      if (!botOnly && idleMs <= 24 * 60 * 60 * 1000) continue;
      const del = new URL(`${SUPABASE_URL}/rest/v1/rooms`);
      del.searchParams.set("code", `eq.${row.code}`);
      await fetch(del, {
        method: "DELETE",
        headers: { ...supabaseHeaders(), Prefer: "return=minimal" },
        signal: AbortSignal.timeout(3000),
      });
    }
  } catch {
    /* limpeza é oportunista: o jogo segue igual */
  }
}

const store: RoomStore = {
  async load(code) {
    const state = await rpc<GameState | null>("rdm_load_room", { p_code: code });
    return state ?? null;
  },
  insert: (state) => rpc<boolean>("rdm_insert_room", { p_state: state }),
  save: (state, expectedVersion) =>
    rpc<boolean>("rdm_save_room", { p_state: state, p_expected: expectedVersion }),
  async remove(code) {
    await rpc<boolean>("rdm_delete_room", { p_code: code });
  },
};

export default async function handler(req: Request): Promise<Response> {
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  if (!SUPABASE_URL || !SERVICE_KEY) {
    return json({ error: "Servidor ainda não configurado: faltam as variáveis do Supabase na Vercel." }, 503);
  }
  let body: { action?: string; args?: unknown };
  try { body = await req.json(); } catch { return json({ error: "Pedido inválido." }, 400); }
  const def = (Actions as unknown as Record<string, { request: { parse: (v: unknown) => never }; handler: (ctx: unknown, args: never) => Promise<unknown> }>)[body.action ?? ""];
  if (!def) return json({ error: "Ação desconhecida." }, 400);
  try {
    if (body.action === "createRoom") await cleanupAbandonedRooms();
    const args = def.request.parse(body.args ?? {});
    const deviceKey = (req.headers.get("x-rdm-device") ?? "").slice(0, 64);
    const result = await def.handler({ store, deviceKey }, args);
    return json({ result });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Algo falhou. Toque de novo.";
    return json({ error: msg }, 400);
  }
}

export const config = { runtime: "edge" };
