import { createFileRoute } from "@tanstack/react-router";
import { dataResponse } from "@/server/data/index.server";

// GET /api/data/<kind>[?mint=…&owner=…]. See src/server/data/index.server.ts.
export const Route = createFileRoute("/api/data/$")({
  server: {
    handlers: {
      GET: ({ request, params }) => dataResponse(params._splat ?? "", new URL(request.url)),
    },
  },
});
