import { NextResponse } from "next/server";
import {
  callMatchmakingAdminAction,
  fetchRuntimeSettings,
  logAdminAction,
  requireAdmin,
} from "@/lib/admin-auth";

interface UpdateSettingsBody {
  open_lounge_enabled?: boolean;
  student_lounge_enabled?: boolean;
  video_unlock_enabled?: boolean;
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: UpdateSettingsBody;
  try {
    body = (await request.json()) as UpdateSettingsBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const current = await fetchRuntimeSettings(auth.supabaseAdmin);

  const nextSettings = {
    id: 1,
    open_lounge_enabled:
      typeof body.open_lounge_enabled === "boolean"
        ? body.open_lounge_enabled
        : current.open_lounge_enabled,
    student_lounge_enabled:
      typeof body.student_lounge_enabled === "boolean"
        ? body.student_lounge_enabled
        : current.student_lounge_enabled,
    video_unlock_enabled:
      typeof body.video_unlock_enabled === "boolean"
        ? body.video_unlock_enabled
        : current.video_unlock_enabled,
    updated_at: new Date().toISOString(),
  };

  const { data: saved, error } = await auth.supabaseAdmin
    .from("app_runtime_settings")
    .upsert(nextSettings, { onConflict: "id" })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const syncResult = await callMatchmakingAdminAction({
    action: "sync_settings",
    settings: {
      open_lounge_enabled: nextSettings.open_lounge_enabled,
      student_lounge_enabled: nextSettings.student_lounge_enabled,
      video_unlock_enabled: nextSettings.video_unlock_enabled,
    },
  });

  await logAdminAction({
    actorId: auth.admin.id,
    action: "UPDATE_RUNTIME_SETTINGS",
    targetId: "app_runtime_settings:1",
    metadata: {
      previous: current,
      next: saved,
      socketSynced: syncResult.ok,
    },
    supabaseAdmin: auth.supabaseAdmin,
  });

  return NextResponse.json({
    settings: saved,
    socketSynced: syncResult.ok,
    socketError: syncResult.ok ? null : syncResult.error ?? null,
  });
}
