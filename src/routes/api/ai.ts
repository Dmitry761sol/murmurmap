import { createFileRoute } from "@tanstack/react-router";
import { aiLine } from "@/server/ai.server";
import { clientIp } from "@/server/env.server";

// POST /api/ai { kind, input } → { text, source: "blockrun" | "fallback", cached }. See src/server/ai.server.ts.
export const Route = createFileRoute("/api/ai")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: { kind?: unknown; input?: unknown };
        try {
          body = await request.json();
        } catch {
          return Response.json({ error: "send JSON: { kind, input }" }, { status: 400 });
        }
        const r = await aiLine(body.kind, body.input, clientIp(request));
        return Response.json(r.body, { status: r.status, headers: { "cache-control": "no-store" } });
      },
    },
  },
});
