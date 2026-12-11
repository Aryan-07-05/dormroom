# DormRoom

A modern, mobile-first Next.js (App Router) + TypeScript + Tailwind CSS web application for a verified college-students-only live social and hangout platform, paired with a standalone Node.js + Express + Socket.io matchmaking & signaling server.

> **Easy Rebranding:** Change the platform name and copy in a single file: [`src/config/brand.ts`](./src/config/brand.ts).

## Features Implemented

### Milestone 1 — Verification Gate, Onboarding & Protected Lobby
1. **Zero-Cost Student Domain Verification Gate (`/`):**
   - Pre-populated global & Indian campus directory + generic academic domain patterns (`.edu`, `.ac.in`, `.edu.au`, `.ac.uk`, etc.) in [`src/data/universities.json`](./src/data/universities.json).
   - `verifyStudentDomain(email)` helper in [`src/lib/verify-student-domain.ts`](./src/lib/verify-student-domain.ts).
   - Supabase Email OTP (`signInWithOtp`, 6-digit `verifyOtp`, and `/auth/callback` magic-link exchange).
   - **"My college doesn't issue student emails"** fallback modal with client-side Student ID preview and `/pending-verification` (`is_verified = false`).
   - **"Continue without a student ID (Open Lounge)"** option for `OPEN_GUEST` accounts (`account_type = 'OPEN_GUEST'`, `is_verified = false`) to access the Open Lounge without spoofing verified college status.
2. **Onboarding (`/onboarding`):**
   - Verified students provide Full Name, Username, Auto-detected University Name, City, Country, Major/Stream (`major_or_stream`), Graduation Year, up to 5 Interest tags, and Vibe Intent (`Friends & Hangouts`, `Study & Projects`, `Open to Dating`), saving with `is_verified = true` and `account_type = 'STUDENT'`.
   - `OPEN_GUEST` users complete a lightweight card (Full Name, Username, City, Country, Interests, Vibe Intent) with `is_verified = false` and `account_type = 'OPEN_GUEST'`.
3. **Protected Main Lobby (`/lobby`):**
   - Protected by [`src/middleware.ts`](./src/middleware.ts).

### Milestone 2 — Real-Time Matchmaking & Signaling Server (`/server`)
1. **Standalone Express + Socket.io Server (`server/`):**
   - Ready for independent deployment on Render or Koyeb free tiers while Next.js runs on Vercel.
   - `GET /health` endpoint returning `{ status: "ok", onlineCount }` for uptime pingers.
   - Socket.io JWT authentication middleware validating Supabase access tokens and rejecting unverified accounts.
   - In-memory matchmaking pools for **My Campus Only** (`MY_CAMPUS`), **Cross-College** (`CROSS_COLLEGE` with `CITY` or `GLOBAL` region filter), and **Open Lounge (Everyone)** (`OPEN_LOUNGE`), preventing self-matching and immediate re-matching after skips (`lastPartnerId`).
   - Live in-room `chat_message` relay, `skip_match`, `leave_room`, and real-time `send_friend_request` / `accept_friend_request` backed by Supabase `friendships`.
2. **Live Lobby & Hangout Room UI:**
   - Typed [`useMatchmakingSocket`](./src/hooks/useMatchmakingSocket.ts) hook authenticated with the active Supabase session token.
   - Pulsing radar search state, City vs. Global sub-toggle, live online student counter, **Live Hangout Room** with ephemeral chat and real-time Friend Request / Friend Vault unlock, and instant updates in [`FriendsDrawer`](./src/components/lobby/FriendsDrawer.tsx).

### Milestone 3 — P2P WebRTC "Blind Vibe" Audio/Video Call Engine
1. **Direct Browser-to-Browser Media ([`useBlindVibeCall`](./src/hooks/useBlindVibeCall.ts)):**
   - Starts every match in **Audio-First "Blind Vibe"** mode (`videoTrack.enabled = false`) with Google STUN servers (`stun:stun.l.google.com:19302`, `stun:stun1.l.google.com:19302`) and optional environment-driven TURN support.
   - Buffers remote ICE candidates until `remoteDescription` is set and falls back gracefully if camera or microphone permissions are denied.
2. **60-Second Countdown & Mutual Video Reveal ([`LiveHangoutRoom`](./src/components/lobby/LiveHangoutRoom.tsx)):**
   - Live audio-level waveform indicators for local and remote voices during the 60-second countdown.
   - Mutual **Unlock Video** handshake (`request_video_unlock` + `partner_wants_video` + `video_unlocked`), Mic Mute/Unmute, Camera Toggle, and **Report User** (writes to Supabase `reports` and skips to the next peer).

### Milestone 4 — Post-Match Friend Vault, NSFW.js Guard & Direct Calling
1. **Persistent Friend Vault ([`FriendVaultModal`](./src/components/lobby/FriendVaultModal.tsx)):**
   - Accessible by clicking any `ACCEPTED` friend in [`FriendsDrawer`](./src/components/lobby/FriendsDrawer.tsx), with live Socket.io online presence badges.
   - Uses Supabase `messages` + Realtime `postgres_changes` for live text and media threads, strictly gated by `status = 'ACCEPTED'` RLS policies.
2. **Zero-Cost Client-Side NSFW Guard ([`nsfw-guard.ts`](./src/lib/nsfw-guard.ts)):**
   - Uses `@tensorflow/tfjs` and `nsfwjs` (cached in browser memory once per session) to scan images (up to 10 MB) and up to 3 sampled frames (start, middle, end) of short videos (up to 25 MB) before upload.
   - Blocks uploads if `Porn > 0.6`, `Hentai > 0.6`, or `Porn + Hentai > 0.7`, ensuring explicit media never reaches Supabase Storage.
3. **Direct Friend Voice & Video Calls ([`useDirectFriendCall`](./src/hooks/useDirectFriendCall.ts)):**
   - Supports `direct_call_invite`, `direct_call_accept`, `direct_call_reject`, `direct_call_end`, and WebRTC signaling scoped to `friendshipId` exclusively between accepted friends.

---

## Required Environment Variables

### 1. Next.js Root (`.env.local`)

Copy `.env.example` to `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
NEXT_PUBLIC_SOCKET_URL=http://localhost:4000

# Optional TURN relay credentials (e.g. Cloudflare Realtime or Metered TURN)
NEXT_PUBLIC_TURN_URLS=
NEXT_PUBLIC_TURN_USERNAME=
NEXT_PUBLIC_TURN_CREDENTIAL=
```

### 2. Matchmaking Server (`server/.env`)

Copy `server/.env.example` to `server/.env`:

```env
PORT=4000
CORS_ORIGIN=http://localhost:3000
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
```

---

## Supabase Setup

1. Create a project in [Supabase](https://supabase.com/).
2. Run [`supabase/schema.sql`](./supabase/schema.sql) in the **Supabase SQL Editor** to create/update `profiles` (`major_or_stream`), `friendships` (`PENDING` / `ACCEPTED` / `DECLINED`), `reports`, `messages` (with Realtime enabled), and the private `friend-vault-media` Storage bucket + RLS policies.
3. Confirm in **Supabase → Storage** that the `friend-vault-media` bucket exists with `Public = false` (created automatically by `schema.sql`, or create it manually named `friend-vault-media` if your SQL user lacks `storage.buckets` insert privileges).
4. In **Authentication → Providers → Email**, enable Email OTP sign-in.
5. In **Authentication → URL Configuration**, add `http://localhost:3000/auth/callback` to **Redirect URLs**.

---

## Running Both Servers Locally

Open two terminals:

**Terminal 1 — Matchmaking & Signaling Server (port 4000):**
```bash
cd server
npm install
npm run dev
```

Verify health endpoint: [http://localhost:4000/health](http://localhost:4000/health)

**Terminal 2 — Next.js App (port 3000):**
```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.
