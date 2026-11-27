import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/supabase/server";

const publishSchema = z.object({
  version_id: z.string().uuid(),
  notes: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const { supabase } = await requireAdmin();
    const body = await req.json();
    const parsed = publishSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "معرف النسخة غير صالح" }, { status: 400 });
    }

    const { data, error } = await supabase.rpc("publish_timetable_version", {
      p_version_id: parsed.data.version_id,
      p_notes: parsed.data.notes ?? null,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "INTERNAL_ERROR";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "صلاحية المدير مطلوبة" }, { status: 403 });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
