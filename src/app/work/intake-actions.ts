"use server";
import { currentWorkSession } from "@/server/work-access";
import { withTransaction } from "@/server/database";
import { intakeInput, registerPlot } from "@/server/regional-intake";
import { findVillage } from "@/features/regions/catalog";
export async function submitPlot(
  form: FormData,
): Promise<"ok" | "invalid" | "unavailable" | "login"> {
  const session = await currentWorkSession();
  if (!session || form.get("applicant") !== session.user.id) return "login";
  const result = intakeInput.safeParse(Object.fromEntries(form));
  if (
    !result.success ||
    !findVillage(result.data.region, result.data.district, result.data.village)
  )
    return "invalid";
  try {
    await withTransaction((db) => registerPlot(db, session.user, result.data));
    return "ok";
  } catch {
    return "unavailable";
  }
}
