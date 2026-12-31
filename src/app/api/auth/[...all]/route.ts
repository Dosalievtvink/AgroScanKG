import { toNextJsHandler } from "better-auth/next-js";
import { workAuth, workAuthEnabled } from "@/server/auth";

export const runtime = "nodejs";

async function handle(request: Request) {
  if (!workAuthEnabled())
    return Response.json({ error: "unavailable" }, { status: 503 });
  const path = new URL(request.url).pathname;
  const allowed =
    request.method === "GET"
      ? path === "/api/auth/get-session"
      : [
          "/api/auth/sign-in/email",
          "/api/auth/sign-up/email",
          "/api/auth/sign-out",
          "/api/auth/change-password",
        ].includes(path);
  if (!allowed) return Response.json({ error: "not_found" }, { status: 404 });
  if (path === "/api/auth/sign-up/email") {
    const body = await request
      .clone()
      .json()
      .catch(() => null);
    if (
      typeof body?.email !== "string" ||
      !/^996[0-9]{9}@phone[.]invalid$/.test(body.email)
    )
      return Response.json(
        { code: "INVALID_PHONE", message: "Invalid phone" },
        { status: 400 },
      );
  }
  if (path === "/api/auth/change-password") {
    const body = await request.clone().json().catch(() => null);
    if (body?.revokeOtherSessions !== true ||
      typeof body.newPassword !== "string" ||
      body.currentPassword === body.newPassword)
      return Response.json({code:"INVALID_CHANGE",message:"Invalid password change"},{status:400});
  }
  const handler = toNextJsHandler(workAuth());
  return request.method === "GET"
    ? handler.GET(request)
    : handler.POST(request);
}

export const GET = handle;
export const POST = handle;
