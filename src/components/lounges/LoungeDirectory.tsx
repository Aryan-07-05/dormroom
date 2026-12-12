"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  BookOpen,
  Gamepad2,
  Headphones,
  Mic,
  MicOff,
  Music2,
  PhoneOff,
  Plus,
  Search,
  Send,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import type { Profile } from "@/types/database";
import { DormRoomHeader } from "@/components/layout/DormRoomHeader";

type LoungeCategory = "All" | "Study" | "Music" | "Gaming" | "Social";

interface LoungeMember {
  id: string;
  fullName: string;
}

interface LoungeItem {
  id: string;
  title: string;
  category: Exclude<LoungeCategory, "All">;
  hostId: string;
  hostName: string;
  topic: string;
  isMember: boolean;
  members: LoungeMember[];
}

interface LoungeDirectoryProps {
  profile: Profile;
  onlineCount: number;
}

const CATEGORY_TABS: Array<{
  id: LoungeCategory;
  label: string;
  icon: typeof Sparkles;
}> = [
  { id: "All", label: "All Lounges", icon: Sparkles },
  { id: "Study", label: "Study", icon: BookOpen },
  { id: "Music", label: "Music", icon: Music2 },
  { id: "Gaming", label: "Gaming", icon: Gamepad2 },
  { id: "Social", label: "Social", icon: Users },
];

const WAVE_HEIGHTS = [40, 75, 55, 95, 65, 85, 45];

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return (parts[0] ?? "DR").slice(0, 2).toUpperCase();
}

export function LoungeDirectory({ profile, onlineCount }: LoungeDirectoryProps) {
  const [lounges, setLounges] = useState<LoungeItem[]>([]);
  const [selectedCategory, setSelectedCategory] =
    useState<LoungeCategory>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeLoungeId, setActiveLoungeId] = useState<string | null>(null);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [loungeChat, setLoungeChat] = useState<
    Array<{ id: string; sender: string; text: string }>
  >([]);
  const [chatDraft, setChatDraft] = useState("");

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] =
    useState<Exclude<LoungeCategory, "All">>("Study");
  const [newTopic, setNewTopic] = useState("");

  const joinedLounges = useMemo(() => {
    return lounges.filter(
      (lounge) =>
        lounge.isMember && lounge.members.some((m) => m.id === profile.id)
    );
  }, [lounges, profile.id]);

  const filteredLounges = useMemo(() => {
    return joinedLounges.filter((lounge) => {
      const matchesCat =
        selectedCategory === "All" || lounge.category === selectedCategory;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        lounge.title.toLowerCase().includes(q) ||
        lounge.topic.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [joinedLounges, selectedCategory, searchQuery]);

  const activeLounge = useMemo(
    () => joinedLounges.find((l) => l.id === activeLoungeId) ?? null,
    [joinedLounges, activeLoungeId]
  );

  const handleLeaveLounge = (loungeId: string) => {
    setLounges((prev) =>
      prev.filter((lounge) => lounge.id !== loungeId)
    );
    if (activeLoungeId === loungeId) {
      setActiveLoungeId(null);
      setLoungeChat([]);
    }
  };

  const handleSendLoungeChat = (event: FormEvent) => {
    event.preventDefault();
    if (!chatDraft.trim() || !activeLounge) return;
    setLoungeChat((prev) => [
      ...prev,
      {
        id: `${Date.now()}`,
        sender: profile.full_name.split(" ")[0],
        text: chatDraft.trim(),
      },
    ]);
    setChatDraft("");
  };

  const handleCreateLounge = (event: FormEvent) => {
    event.preventDefault();
    if (!newTitle.trim()) return;

    const firstName = profile.full_name.split(" ")[0] || profile.username;
    const created: LoungeItem = {
      id: `lounge-${Date.now()}`,
      title: newTitle.trim(),
      category: newCategory,
      hostId: profile.id,
      hostName: firstName,
      topic: newTopic.trim() || "Campus audio hangout",
      isMember: true,
      members: [
        {
          id: profile.id,
          fullName: profile.full_name,
        },
      ],
    };

    setLounges((prev) => [created, ...prev]);
    setNewTitle("");
    setNewTopic("");
    setIsCreateOpen(false);
    setActiveLoungeId(created.id);
    setLoungeChat([
      {
        id: `welcome-${Date.now()}`,
        sender: firstName,
        text: `Created ${created.title}. Share the lounge to invite peers in.`,
      },
    ]);
  };

  return (
    <div className="bg-campus-grid flex min-h-screen flex-col">
      <DormRoomHeader profile={profile} onlineCount={onlineCount} />

      <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row">
        {/* Left Category Sidebar */}
        <aside className="w-full shrink-0 space-y-4 lg:w-64">
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="uiverse-glow-btn flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 px-4 py-3 text-sm font-bold text-white"
          >
            <Plus className="h-4 w-4" />
            <span>Create a Lounge</span>
          </button>

          <div className="rounded-3xl border border-white/[0.07] bg-[#131126]/75 p-3 backdrop-blur-xl">
            <p className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Categories
            </p>
            <div className="flex flex-row gap-1.5 overflow-x-auto lg:flex-col">
              {CATEGORY_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = selectedCategory === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSelectedCategory(tab.id)}
                    className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                      active
                        ? "border border-violet-400/35 bg-violet-500/20 text-white shadow-[0_0_20px_-8px_rgba(168,85,247,0.6)]"
                        : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 ${
                        active ? "text-violet-300" : "text-slate-400"
                      }`}
                    />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex flex-1 flex-col space-y-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white">
                Campus Lounges
              </h1>
              <p className="mt-0.5 text-xs text-slate-400">
                Drop-in group audio rooms you&apos;ve created or joined.
              </p>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search lounges..."
                className="w-full rounded-xl border border-white/[0.07] bg-white/[0.04] py-2.5 pl-10 pr-4 text-xs text-white placeholder:text-slate-500 backdrop-blur-md focus:border-violet-400 focus:outline-none"
              />
            </div>
          </div>

          {/* Active Joined Lounge Stage */}
          {activeLounge && (
            <section className="rounded-3xl border border-violet-400/35 bg-[#141229]/85 p-5 shadow-glow-violet backdrop-blur-xl">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-glow">
                    <Headphones className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-white">
                        {activeLounge.title}
                      </h2>
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        {activeLounge.members.length} in room
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {activeLounge.topic}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsMicMuted((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      isMicMuted
                        ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                        : "border-white/[0.08] bg-white/[0.05] text-white"
                    }`}
                  >
                    {isMicMuted ? (
                      <MicOff className="h-3.5 w-3.5" />
                    ) : (
                      <Mic className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                    {isMicMuted ? "Muted" : "Mic On"}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleLeaveLounge(activeLounge.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-400"
                  >
                    <PhoneOff className="h-3.5 w-3.5" />
                    Leave Lounge
                  </button>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="flex flex-wrap items-center gap-3 lg:col-span-5">
                  {activeLounge.members.map((member) => (
                    <div
                      key={member.id}
                      className="flex flex-col items-center gap-1.5 rounded-2xl border border-white/[0.07] bg-white/[0.03] px-4 py-3"
                    >
                      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-violet-400/40 bg-gradient-to-br from-indigo-500/40 to-violet-500/40 text-xs font-bold text-white">
                        {getInitials(member.fullName)}
                      </div>
                      <span className="text-[10px] text-slate-300">
                        {member.id === profile.id
                          ? "You"
                          : member.fullName.split(" ")[0]}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col rounded-2xl border border-white/[0.07] bg-black/30 lg:col-span-7">
                  <div className="max-h-36 space-y-2 overflow-y-auto p-3">
                    {loungeChat.map((m) => (
                      <p key={m.id} className="text-xs text-slate-200">
                        <strong className="text-violet-300">{m.sender}:</strong>{" "}
                        {m.text}
                      </p>
                    ))}
                  </div>
                  <form
                    onSubmit={handleSendLoungeChat}
                    className="flex items-center gap-2 border-t border-white/[0.07] p-2.5"
                  >
                    <input
                      type="text"
                      value={chatDraft}
                      onChange={(e) => setChatDraft(e.target.value)}
                      placeholder="Drop a message in this lounge..."
                      className="flex-1 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 rounded-xl bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-400"
                    >
                      <Send className="h-3 w-3" />
                      Send
                    </button>
                  </form>
                </div>
              </div>
            </section>
          )}

          {/* Empty State OR Real Joined Lounge Cards */}
          {filteredLounges.length === 0 ? (
            <section className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-white/[0.07] bg-[#131126]/65 px-6 py-16 text-center backdrop-blur-xl">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.04] text-violet-300">
                <Headphones className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-bold text-white">
                You&apos;re not in any lounge yet
              </h2>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-400">
                Create a lounge or join one with an invite to see it here.
              </p>
              <button
                type="button"
                onClick={() => setIsCreateOpen(true)}
                className="uiverse-glow-btn mt-5 inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-500 to-violet-500 px-5 py-2.5 text-xs font-bold text-white"
              >
                <Plus className="h-4 w-4" />
                <span>+ Create a Lounge</span>
              </button>
            </section>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredLounges.map((lounge) => {
                const isActiveStage = activeLoungeId === lounge.id;
                const visibleMembers = lounge.members.slice(0, 4);
                const overflowCount = Math.max(
                  0,
                  lounge.members.length - visibleMembers.length
                );

                return (
                  <article
                    key={lounge.id}
                    className="uiverse-card-hover flex flex-col justify-between rounded-3xl border border-white/[0.07] bg-[#131126]/75 p-5 backdrop-blur-xl"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="rounded-full border border-violet-400/30 bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-violet-200">
                          {lounge.category}
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                          {lounge.members.length} active
                        </span>
                      </div>

                      <h2 className="mt-3 text-base font-bold text-white">
                        {lounge.title}
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-slate-400">
                        {lounge.topic}
                      </p>
                    </div>

                    <div className="mt-5 space-y-4">
                      {/* Real member avatars + audio wave */}
                      <div className="flex items-center justify-between">
                        <div className="flex -space-x-2">
                          {visibleMembers.map((member) => (
                            <span
                              key={member.id}
                              title={member.fullName}
                              className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#131126] bg-gradient-to-br from-indigo-500/80 to-violet-500/80 text-[10px] font-bold text-white"
                            >
                              {getInitials(member.fullName)}
                            </span>
                          ))}
                          {overflowCount > 0 && (
                            <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#131126] bg-white/10 text-[10px] font-semibold text-slate-300">
                              +{overflowCount}
                            </span>
                          )}
                        </div>

                        <div
                          className="flex h-6 items-end gap-1"
                          aria-hidden="true"
                        >
                          {WAVE_HEIGHTS.map((pct, i) => (
                            <span
                              key={i}
                              style={{
                                height: `${Math.round((pct / 100) * 20)}px`,
                                animationDelay: `${i * 0.12}s`,
                              }}
                              className="animate-wave-bar w-1 rounded-full bg-gradient-to-t from-indigo-400 to-emerald-400"
                            />
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveLoungeId(lounge.id)}
                          className={`flex flex-1 items-center justify-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-bold transition ${
                            isActiveStage
                              ? "border border-emerald-400/40 bg-emerald-500/20 text-emerald-200"
                              : "border border-white/10 bg-white/[0.06] text-white hover:bg-white/[0.1]"
                          }`}
                        >
                          <Headphones className="h-3.5 w-3.5" />
                          <span>
                            {isActiveStage ? "Active in Lounge" : "Open Stage"}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleLeaveLounge(lounge.id)}
                          className="inline-flex items-center gap-1.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
                        >
                          <PhoneOff className="h-3.5 w-3.5" />
                          <span>Leave Lounge</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </main>
      </div>

      {/* Create a Lounge Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="glass-panel-strong w-full max-w-md rounded-3xl border border-white/[0.07] p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">
                Create a Campus Lounge
              </h2>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateLounge} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Lounge Name *
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Calculus II Problem Set Lounge"
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Category
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {(["Study", "Music", "Gaming", "Social"] as const).map(
                    (cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setNewCategory(cat)}
                        className={`rounded-xl border py-2 text-xs font-semibold transition ${
                          newCategory === cat
                            ? "border-violet-400 bg-violet-500/25 text-white"
                            : "border-white/10 bg-white/[0.03] text-slate-400"
                        }`}
                      >
                        {cat}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Topic / Vibe
                </label>
                <input
                  type="text"
                  value={newTopic}
                  onChange={(e) => setNewTopic(e.target.value)}
                  placeholder="What are you hanging out or studying for?"
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="uiverse-glow-btn rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 px-5 py-2 text-xs font-bold text-white"
                >
                  Launch Lounge
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
