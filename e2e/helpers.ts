import type { Page } from "@playwright/test";

export const PASSWORD = process.env.E2E_PASSWORD ?? process.env.DEV_SEED_PASSWORD ?? "Dev-Seed-Passw0rd!";
export const ACCOUNTS = { chw: "chw@demo.aidcare.test", clinician: "clinician@demo.aidcare.test", admin: "admin@demo.aidcare.test" } as const;
const API = process.env.E2E_API_URL ?? "http://localhost:4000/api/v1";

/** Sessions come from global-setup (e2e/.auth/<role>.json). Projects default to the health worker; use `as(role)` for others. */
export const as = (who: keyof typeof ACCOUNTS) => ({ storageState: `e2e/.auth/${who}.json` });

/** Calls the API from the page so the session cookie and CSRF header are the real ones. */
export async function api<T = any>(page: Page, method: string, path: string, body?: unknown): Promise<T> {
  return page.evaluate(async ([m, p, b, base]) => {
    const csrf = document.cookie.split("; ").find((c) => c.startsWith("aid_csrf="))?.split("=")[1];
    const r = await fetch(base + p, { method: m as string, credentials: "include", headers: { "content-type": "application/json", "x-csrf-token": csrf ?? "" }, body: b ? JSON.stringify(b) : undefined });
    return r.json();
  }, [method, path, body, API] as const) as Promise<T>;
}

export const firstPatientId = async (page: Page) => (await api(page, "GET", "/patients?limit=1")).items[0].id as string;

/** A consultation with one completed emergency turn, created through the API. */
export async function emergencyConsultation(page: Page) {
  const pid = await firstPatientId(page);
  const c = await api(page, "POST", "/consultations", { patientId: pid, mode: "TRIAGE", languageSetting: "MIXED" });
  await api(page, "POST", `/consultations/${c.id}/turns`, { clientMsgId: `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, text: "abeg my pikin no fit breathe well, ya yi zazzabi kuma chest dey pull in since morning", inputType: "TEXT" });
  return c.id as string;
}
