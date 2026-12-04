// Portal-owned. Identity is file-based; environment values never enter public responses.
import { createFileRoute } from "@tanstack/react-router";
import identity from "../../../../../.guardian/identity.json";
import masterPatch from "../../../../../MASTER_PATCH.md?raw";
const raw = identity.portalKey;
const portalKey = typeof raw === "string" && /^[a-z0-9-]{3,60}$/i.test(raw) ? raw : "unknown-portal";
const number = Number(masterPatch.match(/^#\s*MASTER\s+PATCH\s+v(\d+)/im)?.[1] ?? 0);
export const Route = createFileRoute("/api/public/portal/version")({ server: { handlers: {
  GET: async () => Response.json({ ok: number > 0, portalKey, role: identity.role === "master" ? "master" : "slave", agentVersion: Number.isInteger(identity.agentVersion) ? identity.agentVersion : 6, patchVersion: number ? `v${number}` : "unknown", patchVersionNumber: number }, { headers: { "Cache-Control": "no-store" } }),
} } });
