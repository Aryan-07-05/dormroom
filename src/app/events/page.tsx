import { EventsHub } from "@/components/events/EventsHub";
import { getAuthenticatedLobbyContext } from "@/lib/lobby-data";
import { createClient } from "@/lib/supabase/server";
import type {
  CampusEventAttendee,
  CampusEventRecord,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function EventsPage() {
  const { profile, friendships, globalOnlineCount } =
    await getAuthenticatedLobbyContext();

  const supabase = await createClient();

  const { data: rawEvents } = await supabase
    .from("campus_events")
    .select(
      "id, title, host_label, description, location, category, starts_at, max_spots, created_by, created_at"
    )
    .order("starts_at", { ascending: true });

  const eventRows = rawEvents ?? [];
  const eventIds = eventRows.map((ev) => ev.id as string);

  let rsvpRows: Array<{
    event_id: string;
    user_id: string;
    created_at: string;
  }> = [];

  if (eventIds.length > 0) {
    const { data: rawRsvps } = await supabase
      .from("event_rsvps")
      .select("event_id, user_id, created_at")
      .in("event_id", eventIds)
      .order("created_at", { ascending: true });
    rsvpRows = (rawRsvps ?? []) as Array<{
      event_id: string;
      user_id: string;
      created_at: string;
    }>;
  }

  const attendeeIds = Array.from(new Set(rsvpRows.map((r) => r.user_id)));
  let attendeeNameMap = new Map<string, string>();

  if (attendeeIds.length > 0) {
    const { data: attendeeProfiles } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", attendeeIds);

    if (attendeeProfiles) {
      attendeeNameMap = new Map(
        attendeeProfiles.map((p) => [
          p.id as string,
          (p.full_name as string) || "Student",
        ])
      );
    }
  }

  const attendeesByEvent = new Map<string, CampusEventAttendee[]>();
  for (const rsvp of rsvpRows) {
    const list = attendeesByEvent.get(rsvp.event_id) ?? [];
    list.push({
      user_id: rsvp.user_id,
      full_name: attendeeNameMap.get(rsvp.user_id) ?? "Student",
      created_at: rsvp.created_at,
    });
    attendeesByEvent.set(rsvp.event_id, list);
  }

  const initialEvents: CampusEventRecord[] = eventRows.map((ev) => {
    const attendees = attendeesByEvent.get(ev.id as string) ?? [];
    return {
      id: ev.id as string,
      title: ev.title as string,
      host_label: (ev.host_label as string | null) ?? null,
      description: (ev.description as string | null) ?? null,
      location: (ev.location as string | null) ?? null,
      category: (ev.category as string) || "Social",
      starts_at: ev.starts_at as string,
      max_spots: typeof ev.max_spots === "number" ? ev.max_spots : null,
      created_by: (ev.created_by as string | null) ?? null,
      created_at: ev.created_at as string,
      attendees,
      has_rsvped: attendees.some((a) => a.user_id === profile.id),
    };
  });

  const pendingFriendCount = friendships.filter(
    (f) => f.status === "PENDING" && f.addressee_id === profile.id
  ).length;

  return (
    <EventsHub
      profile={profile}
      initialEvents={initialEvents}
      initialOnlineCount={globalOnlineCount}
      pendingFriendCount={pendingFriendCount}
    />
  );
}
