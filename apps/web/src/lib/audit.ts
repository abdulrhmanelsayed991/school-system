import type { SupabaseClient } from "@supabase/supabase-js";

export async function recordAuditLog(
  supabase: SupabaseClient,
  params: {
    actorProfileId: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    summaryAr: string;
    oldData?: Record<string, unknown> | null;
    newData?: Record<string, unknown> | null;
    affectedTeacherId?: string | null;
  }
) {
  const { error } = await supabase.from("audit_logs").insert({
    actor_profile_id: params.actorProfileId,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId ?? null,
    summary_ar: params.summaryAr,
    old_data: params.oldData ?? null,
    new_data: params.newData ?? null,
    affected_teacher_id: params.affectedTeacherId ?? null,
  });
  if (error) {
    console.error("Failed to record audit log:", error.message);
  }
}
