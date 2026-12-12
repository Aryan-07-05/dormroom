"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { createPeerConnectionConfig } from "@/lib/webrtc-ice";

export type CallConnectionState =
  | "initializing"
  | "connecting"
  | "connected"
  | "disconnected"
  | "failed";

interface UseBlindVibeCallOptions {
  socket: Socket | null;
  roomId: string | null;
  isInitiator: boolean;
  partnerLeft: boolean;
  enabled?: boolean;
}

const BLIND_VIBE_DURATION_SECONDS = 60;
const MAX_ICE_RESTARTS = 2;

function getNormalizedAudioLevel(analyser: AnalyserNode): number {
  const data = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(data);
  if (data.length === 0) return 0;

  let sum = 0;
  for (let i = 0; i < data.length; i += 1) {
    sum += data[i];
  }
  const avg = sum / data.length;
  return Math.min(1, avg / 95);
}

export function useBlindVibeCall({
  socket,
  roomId,
  isInitiator,
  partnerLeft,
  enabled = true,
}: UseBlindVibeCallOptions) {
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const makingOfferRef = useRef(false);
  const ignoreOfferRef = useRef(false);
  const isSettingRemoteAnswerPendingRef = useRef(false);
  const iceRestartCountRef = useRef(0);
  const lastIceRestartAtRef = useRef(0);
  const mediaReadyRef = useRef(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const [localStreamState, setLocalStreamState] = useState<MediaStream | null>(
    null
  );
  const [remoteStreamState, setRemoteStreamState] =
    useState<MediaStream | null>(null);

  const [callState, setCallState] =
    useState<CallConnectionState>("initializing");
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [hasCameraTrack, setHasCameraTrack] = useState(false);

  const [secondsRemaining, setSecondsRemaining] = useState(
    BLIND_VIBE_DURATION_SECONDS
  );
  const [hasRequestedVideo, setHasRequestedVideo] = useState(false);
  const [partnerWantsVideo, setPartnerWantsVideo] = useState(false);
  const [isVideoUnlocked, setIsVideoUnlocked] = useState(false);

  const [localAudioLevel, setLocalAudioLevel] = useState(0);
  const [remoteAudioLevel, setRemoteAudioLevel] = useState(0);

  // Bind srcObject reliably whenever streams or video-revealed/camera DOM mount states change
  useEffect(() => {
    const localVideoEl = localVideoRef.current;
    if (localVideoEl && localStreamState) {
      if (localVideoEl.srcObject !== localStreamState) {
        localVideoEl.srcObject = localStreamState;
      }
      void localVideoEl.play().catch(() => undefined);
    }

    const remoteVideoEl = remoteVideoRef.current;
    if (remoteVideoEl && remoteStreamState) {
      if (remoteVideoEl.srcObject !== remoteStreamState) {
        remoteVideoEl.srcObject = remoteStreamState;
      }
      void remoteVideoEl.play().catch(() => undefined);
    }

    const remoteAudioEl = remoteAudioRef.current;
    if (remoteAudioEl && remoteStreamState) {
      if (remoteAudioEl.srcObject !== remoteStreamState) {
        remoteAudioEl.srcObject = remoteStreamState;
      }
      void remoteAudioEl.play().catch(() => undefined);
    }
  }, [
    localStreamState,
    remoteStreamState,
    isVideoUnlocked,
    isCameraOff,
    hasCameraTrack,
  ]);

  const cleanupCall = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => undefined);
      audioContextRef.current = null;
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }

    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((track) => track.stop());
      remoteStreamRef.current = null;
    }

    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onnegotiationneeded = null;
      pcRef.current.oniceconnectionstatechange = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }

    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }

    setLocalStreamState(null);
    setRemoteStreamState(null);

    pendingIceRef.current = [];
    pendingOfferRef.current = null;
    makingOfferRef.current = false;
    ignoreOfferRef.current = false;
    isSettingRemoteAnswerPendingRef.current = false;
    iceRestartCountRef.current = 0;
    lastIceRestartAtRef.current = 0;
    mediaReadyRef.current = false;
  }, []);

  const sendRenegotiationOffer = useCallback(
    async (iceRestart = false) => {
      const pc = pcRef.current;
      if (!pc || !socket || !roomId || makingOfferRef.current) return;

      try {
        makingOfferRef.current = true;
        const offer = await pc.createOffer(
          iceRestart ? { iceRestart: true } : undefined
        );
        if (pcRef.current !== pc) return;
        await pc.setLocalDescription(offer);
        socket.emit("webrtc_offer", {
          roomId,
          offer: pc.localDescription ?? offer,
        });
      } catch {
        setCallState("failed");
      } finally {
        makingOfferRef.current = false;
      }
    },
    [socket, roomId]
  );

  const ensureLiveVideoTrackAttached = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc) return;

    let stream = localStreamRef.current;
    let videoTrack =
      stream?.getVideoTracks().find((t) => t.readyState === "live") ?? null;

    if (!videoTrack && typeof navigator !== "undefined" && navigator.mediaDevices) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
        videoTrack = camStream.getVideoTracks()[0] ?? null;
        if (videoTrack) {
          if (!stream) {
            stream = new MediaStream([videoTrack]);
            localStreamRef.current = stream;
          } else {
            stream.addTrack(videoTrack);
          }
          setLocalStreamState(new MediaStream(stream.getTracks()));
          setMediaNotice(null);
        }
      } catch {
        setMediaNotice(
          "Camera permission denied or unavailable — staying audio-only."
        );
        return;
      }
    }

    if (!videoTrack || !stream) return;

    videoTrack.enabled = true;
    setHasCameraTrack(true);
    setIsCameraOff(false);

    const existingVideoSender = pc
      .getSenders()
      .find((sender) => sender.track?.kind === "video");

    if (existingVideoSender) {
      const needsRenegotiation = existingVideoSender.track?.id !== videoTrack.id;
      await existingVideoSender.replaceTrack(videoTrack);
      if (needsRenegotiation && mediaReadyRef.current) {
        await sendRenegotiationOffer(false);
      }
    } else {
      pc.addTrack(videoTrack, stream);
      if (mediaReadyRef.current) {
        await sendRenegotiationOffer(false);
      }
    }
  }, [sendRenegotiationOffer]);

  // 60-second Blind-Vibe countdown timer
  useEffect(() => {
    if (!enabled || !roomId || partnerLeft) return;

    setSecondsRemaining(BLIND_VIBE_DURATION_SECONDS);
    const interval = setInterval(() => {
      setSecondsRemaining((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(interval);
  }, [enabled, roomId, partnerLeft]);

  // Stop media immediately when partner leaves
  useEffect(() => {
    if (partnerLeft) {
      cleanupCall();
      setCallState("disconnected");
    }
  }, [partnerLeft, cleanupCall]);

  // Main WebRTC setup, signaling & audio-level metering
  useEffect(() => {
    if (!enabled || !socket || !roomId || partnerLeft) {
      return;
    }

    const activeSocket = socket;
    const polite = !isInitiator;
    let cancelled = false;

    setCallState("initializing");
    setMediaNotice(null);
    setMediaError(null);
    setIsMicMuted(false);
    setIsCameraOff(false);
    setHasCameraTrack(false);
    setHasRequestedVideo(false);
    setPartnerWantsVideo(false);
    setIsVideoUnlocked(false);
    setLocalAudioLevel(0);
    setRemoteAudioLevel(0);

    iceRestartCountRef.current = 0;
    lastIceRestartAtRef.current = 0;
    makingOfferRef.current = false;
    ignoreOfferRef.current = false;
    isSettingRemoteAnswerPendingRef.current = false;
    mediaReadyRef.current = false;

    const pc = new RTCPeerConnection(createPeerConnectionConfig());
    pcRef.current = pc;

    const remoteStream = new MediaStream();
    remoteStreamRef.current = remoteStream;
    setRemoteStreamState(remoteStream);

    let localAnalyser: AnalyserNode | null = null;
    let remoteAnalyser: AnalyserNode | null = null;

    const ensureAudioContext = (): AudioContext | null => {
      if (typeof window === "undefined") return null;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      if (!audioContextRef.current) {
        audioContextRef.current = new AudioCtx();
      }
      if (audioContextRef.current.state === "suspended") {
        void audioContextRef.current.resume().catch(() => undefined);
      }
      return audioContextRef.current;
    };

    const startAudioLevelLoop = () => {
      if (rafRef.current !== null) return;
      let lastTick = 0;
      const tick = (now: number) => {
        if (cancelled) return;
        if (now - lastTick >= 75) {
          lastTick = now;
          if (localAnalyser) {
            setLocalAudioLevel(getNormalizedAudioLevel(localAnalyser));
          }
          if (remoteAnalyser) {
            setRemoteAudioLevel(getNormalizedAudioLevel(remoteAnalyser));
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    };

    const flushPendingIceCandidates = async () => {
      if (!pc.remoteDescription) return;
      const queued = [...pendingIceRef.current];
      pendingIceRef.current = [];
      for (const candidate of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale candidates after renegotiation/close
        }
      }
    };

    const attemptIceRecovery = () => {
      if (cancelled) return;
      const now = Date.now();
      if (now - lastIceRestartAtRef.current < 1500) {
        return;
      }

      if (iceRestartCountRef.current >= MAX_ICE_RESTARTS) {
        setCallState("failed");
        return;
      }

      iceRestartCountRef.current += 1;
      lastIceRestartAtRef.current = now;
      setCallState("connecting");

      if (!polite) {
        void sendRenegotiationOffer(true);
      } else {
        activeSocket.emit("webrtc_ice_restart", { roomId });
      }
    };

    const processIncomingOffer = async (offer: RTCSessionDescriptionInit) => {
      if (cancelled) return;

      const readyForOffer =
        !makingOfferRef.current &&
        (pc.signalingState === "stable" ||
          isSettingRemoteAnswerPendingRef.current);
      const offerCollision = !readyForOffer;

      ignoreOfferRef.current = !polite && offerCollision;
      if (ignoreOfferRef.current) {
        return;
      }

      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      await flushPendingIceCandidates();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      activeSocket.emit("webrtc_answer", {
        roomId,
        answer: pc.localDescription ?? answer,
      });
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && !cancelled) {
        activeSocket.emit("webrtc_ice_candidate", {
          roomId,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.onnegotiationneeded = () => {
      if (cancelled || !mediaReadyRef.current) return;
      if (!polite || pc.remoteDescription) {
        void sendRenegotiationOffer(false);
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (cancelled) return;
      const iceState = pc.iceConnectionState;
      if (iceState === "connected" || iceState === "completed") {
        iceRestartCountRef.current = 0;
        setCallState("connected");
      } else if (iceState === "checking") {
        setCallState("connecting");
      } else if (iceState === "failed") {
        attemptIceRecovery();
      } else if (iceState === "closed") {
        setCallState("disconnected");
      }
    };

    pc.onconnectionstatechange = () => {
      if (cancelled) return;
      const state = pc.connectionState;
      if (state === "connected") {
        iceRestartCountRef.current = 0;
        setCallState("connected");
      } else if (state === "connecting") {
        setCallState("connecting");
      } else if (state === "failed") {
        attemptIceRecovery();
      } else if (state === "disconnected") {
        setCallState("connecting");
      } else if (state === "closed") {
        setCallState("disconnected");
      }
    };

    pc.ontrack = (event) => {
      if (cancelled) return;
      const incomingStream = event.streams[0];
      if (incomingStream) {
        incomingStream.getTracks().forEach((track) => {
          if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
            remoteStream.addTrack(track);
          }
        });
      } else if (
        !remoteStream.getTracks().some((t) => t.id === event.track.id)
      ) {
        remoteStream.addTrack(event.track);
      }

      // Emit a fresh MediaStream wrapper so React state always notifies useEffect
      setRemoteStreamState(new MediaStream(remoteStream.getTracks()));

      if (event.track.kind === "audio" && !remoteAnalyser) {
        try {
          const ctx = ensureAudioContext();
          if (ctx) {
            const source = ctx.createMediaStreamSource(
              new MediaStream([event.track])
            );
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 64;
            source.connect(analyser);
            remoteAnalyser = analyser;
            startAudioLevelLoop();
          }
        } catch {
          // Audio metering is non-critical
        }
      }
    };

    const handleOffer = async (payload: {
      roomId?: string;
      offer?: RTCSessionDescriptionInit;
    }) => {
      if (cancelled || payload?.roomId !== roomId || !payload?.offer) return;
      if (!mediaReadyRef.current) {
        pendingOfferRef.current = payload.offer;
        return;
      }
      try {
        await processIncomingOffer(payload.offer);
      } catch {
        if (!ignoreOfferRef.current) {
          setCallState("failed");
        }
      }
    };

    const handleAnswer = async (payload: {
      roomId?: string;
      answer?: RTCSessionDescriptionInit;
    }) => {
      if (cancelled || payload?.roomId !== roomId || !payload?.answer) return;
      isSettingRemoteAnswerPendingRef.current = true;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.answer));
        await flushPendingIceCandidates();
      } catch {
        setCallState("failed");
      } finally {
        isSettingRemoteAnswerPendingRef.current = false;
      }
    };

    const handleIceCandidate = async (payload: {
      roomId?: string;
      candidate?: RTCIceCandidateInit;
    }) => {
      if (cancelled || payload?.roomId !== roomId || !payload?.candidate) return;
      if (!pc.remoteDescription) {
        pendingIceRef.current.push(payload.candidate);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
      } catch {
        // Ignore invalid/late ICE candidates
      }
    };

    const handleIceRestartSignal = (payload: { roomId?: string }) => {
      if (cancelled || payload?.roomId !== roomId || polite) return;
      void sendRenegotiationOffer(true);
    };

    const handlePartnerWantsVideo = (payload: { roomId?: string }) => {
      if (cancelled || payload?.roomId !== roomId) return;
      setPartnerWantsVideo(true);
    };

    const handleVideoUnlocked = (payload: { roomId?: string }) => {
      if (cancelled || payload?.roomId !== roomId) return;
      setSecondsRemaining(0);
      setHasRequestedVideo(true);
      setPartnerWantsVideo(true);
      setIsVideoUnlocked(true);
      void ensureLiveVideoTrackAttached();
    };

    // Register listeners synchronously before awaiting getUserMedia so early signals are buffered
    activeSocket.on("webrtc_offer", handleOffer);
    activeSocket.on("webrtc_answer", handleAnswer);
    activeSocket.on("webrtc_ice_candidate", handleIceCandidate);
    activeSocket.on("webrtc_ice_restart", handleIceRestartSignal);
    activeSocket.on("partner_wants_video", handlePartnerWantsVideo);
    activeSocket.on("video_unlocked", handleVideoUnlocked);

    async function acquireMediaAndStart() {
      let stream: MediaStream | null = null;

      if (typeof navigator !== "undefined" && navigator.mediaDevices) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
            },
            video: {
              facingMode: "user",
              width: { ideal: 640 },
              height: { ideal: 480 },
            },
          });
        } catch {
          // Graceful fallback to audio-only if camera is missing or camera permission denied
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: {
                echoCancellation: true,
                noiseSuppression: true,
              },
              video: false,
            });
            if (!cancelled) {
              setMediaNotice(
                "Camera unavailable or denied — running in audio-only mode."
              );
            }
          } catch {
            if (!cancelled) {
              setMediaError(
                "Microphone access was denied. Enable mic permissions in your browser to speak — you can still listen and use text chat."
              );
            }
          }
        }
      } else if (!cancelled) {
        setMediaError(
          "Media devices are unavailable in this browser context. Text chat remains active."
        );
      }

      if (cancelled) {
        stream?.getTracks().forEach((track) => track.stop());
        return;
      }

      if (stream) {
        // Strictly enforce Audio-First "Blind Vibe" at call start
        const videoTracks = stream.getVideoTracks();
        videoTracks.forEach((track) => {
          track.enabled = false;
        });
        setHasCameraTrack(videoTracks.length > 0);

        localStreamRef.current = stream;
        setLocalStreamState(stream);
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });

        // Pre-allocate video recvonly transceiver when local camera is absent so remote video can still arrive on reveal
        if (videoTracks.length === 0 && !polite) {
          pc.addTransceiver("video", { direction: "recvonly" });
        }

        if (stream.getAudioTracks().length > 0) {
          try {
            const ctx = ensureAudioContext();
            if (ctx) {
              const source = ctx.createMediaStreamSource(stream);
              const analyser = ctx.createAnalyser();
              analyser.fftSize = 64;
              source.connect(analyser);
              localAnalyser = analyser;
              startAudioLevelLoop();
            }
          } catch {
            // Audio metering is non-critical
          }
        }
      } else if (!polite) {
        // Allow listen/watch peer connection when local media is denied
        pc.addTransceiver("audio", { direction: "recvonly" });
        pc.addTransceiver("video", { direction: "recvonly" });
      }

      mediaReadyRef.current = true;
      setCallState("connecting");

      if (!polite) {
        await sendRenegotiationOffer(false);
      } else if (pendingOfferRef.current) {
        const queuedOffer = pendingOfferRef.current;
        pendingOfferRef.current = null;
        try {
          await processIncomingOffer(queuedOffer);
        } catch {
          if (!cancelled && !ignoreOfferRef.current) setCallState("failed");
        }
      }
    }

    void acquireMediaAndStart();

    return () => {
      cancelled = true;
      activeSocket.off("webrtc_offer", handleOffer);
      activeSocket.off("webrtc_answer", handleAnswer);
      activeSocket.off("webrtc_ice_candidate", handleIceCandidate);
      activeSocket.off("webrtc_ice_restart", handleIceRestartSignal);
      activeSocket.off("partner_wants_video", handlePartnerWantsVideo);
      activeSocket.off("video_unlocked", handleVideoUnlocked);
      cleanupCall();
    };
  }, [
    enabled,
    socket,
    roomId,
    isInitiator,
    partnerLeft,
    cleanupCall,
    sendRenegotiationOffer,
    ensureLiveVideoTrackAttached,
  ]);

  const toggleMic = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !isMicMuted;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setIsMicMuted(nextMuted);
  }, [isMicMuted]);

  const toggleCamera = useCallback(() => {
    if (!isVideoUnlocked) return;
    const stream = localStreamRef.current;
    const liveVideoTracks =
      stream?.getVideoTracks().filter((t) => t.readyState === "live") ?? [];

    if (liveVideoTracks.length === 0) {
      void ensureLiveVideoTrackAttached();
      return;
    }

    const nextCameraOff = !isCameraOff;
    liveVideoTracks.forEach((track) => {
      track.enabled = !nextCameraOff;
    });
    setIsCameraOff(nextCameraOff);
  }, [isVideoUnlocked, isCameraOff, ensureLiveVideoTrackAttached]);

  const requestVideoUnlock = useCallback(() => {
    if (!socket || !roomId || partnerLeft || secondsRemaining > 0) return;
    setHasRequestedVideo(true);
    socket.emit("request_video_unlock", { roomId });
  }, [socket, roomId, partnerLeft, secondsRemaining]);

  return {
    localVideoRef,
    remoteVideoRef,
    remoteAudioRef,
    callState,
    mediaNotice,
    mediaError,
    isMicMuted,
    isCameraOff,
    hasCameraTrack,
    secondsRemaining,
    hasRequestedVideo,
    partnerWantsVideo,
    isVideoUnlocked,
    localAudioLevel,
    remoteAudioLevel,
    toggleMic,
    toggleCamera,
    requestVideoUnlock,
    cleanupCall,
  };
}
