// Cliente das ações na versão pública: POST /api/actions (função da Vercel),
// mesmo formato do artifact. Tipos vêm de server/src/actions.ts.
import type { Actions } from "../../server/src/actions";

type ActionName = keyof typeof Actions;
type Args<K extends ActionName> = Parameters<(typeof Actions)[K]["handler"]>[1];
type Result<K extends ActionName> = Awaited<ReturnType<(typeof Actions)[K]["handler"]>>;

export type ApiResponse<_A, K> = Result<Extract<K, ActionName>>;

function deviceKey(): string {
  try {
    let id = localStorage.getItem("rdm-device");
    if (!id) {
      id = Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem("rdm-device", id);
    }
    return id;
  } catch {
    return "";
  }
}

async function call<K extends ActionName>(action: K, args: Args<K>): Promise<Result<K>> {
  const res = await fetch("/api/actions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-rdm-device": deviceKey() },
    body: JSON.stringify({ action, args }),
  });
  const data = (await res.json().catch(() => ({}))) as { result?: Result<K>; error?: string };
  if (!res.ok || data.error) {
    throw new Error(data.error ?? "A conexão falhou por um instante. Toque de novo.");
  }
  return data.result as Result<K>;
}

export const api = new Proxy({} as { [K in ActionName]: (args: Args<K>) => Promise<Result<K>> }, {
  get: (_t, prop: string) => (args: never) => call(prop as ActionName, args),
});
