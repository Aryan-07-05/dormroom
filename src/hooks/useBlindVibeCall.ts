"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { buildIceServers } from "@/lib/webrtc-ice";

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
}

const BLIND_VIBE_DURATION_SECONDS = 60;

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
}: UseBlindVibeCallOptions) {
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const [callState, setCallState] =
    useState<CallConnectionState>("initializing");
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [hasCameraTrack, setHasCameraTrack] = useState(false);
  const [hasRemoteStream, setHasRemoteStream] = useState(false);

  const [secondsRemaining, setSecondsRemaining] = useState(
    BLIND_VIBE_DURATION_SECONDS
  );
  const [hasRequestedVideo, setHasRequestedVideo] = useState(false);
  const [partnerWantsVideo, setPartnerWantsVideo] = useState(false);
  const [isVideoUnlocked, setIsVideoUnlocked] = useState(false);

  const [localAudioLevel, setLocalAudioLevel] = useState(0);
  const [remoteAudioLevel, setRemoteAudioLevel] = useState(0);

  const attachStreamsToElements = useCallback(() => {
    if (localVideoRef.current && localStreamRef.current) {
      if (localVideoRef.current.srcObject !== localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
    }

    if (remoteVideoRef.current && remoteStreamRef.current) {
      if (remoteVideoRef.current.srcObject !== remoteStreamRef.current) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current;
      }
    }

    if (remoteAudioRef.current && remoteStreamRef.current) {
      if (remoteAudioRef.current.srcObject !== remoteStreamRef.current) {
        remoteAudioRef.current.srcObject = remoteStreamRef.current;
      }
    }
  }, []);

  // Re-attach streams whenever video elements mount on unlock
  useEffect(() => {
    attachStreamsToElements();
  }, [isVideoUnlocked, hasRemoteStream, attachStreamsToElements]);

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

    pendingIceRef.current = [];
    pendingOfferRef.current = null;
  }, []);

  // 60-second Blind-Vibe countdown timer
  useEffect(() => {
    if (!roomId || partnerLeft) return;

    setSecondsRemaining(BLIND_VIBE_DURATION_SECONDS);
    const interval = setInterval(() => {
      setSecondsRemaining((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(interval);
  }, [roomId, partnerLeft]);

  // Stop media immediately when partner leaves
  useEffect(() => {
    if (partnerLeft) {
      cleanupCall();
      setCallState("disconnected");
    }
  }, [partnerLeft, cleanupCall]);

  // Main WebRTC setup, signaling & audio-level metering
  useEffect(() => {
    if (!socket || !roomId || partnerLeft) {
      return;
    }

    const activeSocket = socket;
    let cancelled = false;
    setCallState("initializing");
    setMediaNotice(null);
    setMediaError(null);
    setIsMicMuted(false);
    setIsCameraOff(false);
    setHasCameraTrack(false);
    setHasRemoteStream(false);
    setHasRequestedVideo(false);
    setPartnerWantsVideo(false);
    setIsVideoUnlocked(false);
    setLocalAudioLevel(0);
    setRemoteAudioLevel(0);

    const pc = new RTCPeerConnection({
      iceServers: buildIceServers(),
    });
    pcRef.current = pc;

    const remoteStream = new MediaStream();
    remoteStreamRef.current = remoteStream;

    let localAnalyser: AnalyserNode | null = null;
    let remoteAnalyser: AnalyserNode | null = null;
    let mediaReady = false;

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

    const processIncomingOffer = async (offer: RTCSessionDescriptionInit) => {
      if (cancelled) return;
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      await flushPendingIceCandidates();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      activeSocket.emit("webrtc_answer", { roomId, answer });
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && !cancelled) {
        activeSocket.emit("webrtc_ice_candidate", {
          roomId,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (cancelled) return;
      const state = pc.connectionState;
      if (state === "connected") {
        setCallState("connected");
      } else if (state === "connecting") {
        setCallState("connecting");
      } else if (state === "failed") {
        setCallState("failed");
      } else if (state === "disconnected" || state === "closed") {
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
      } else if (!remoteStream.getTracks().some((t) => t.id === event.track.id)) {
        remoteStream.addTrack(event.track);
      }

      setHasRemoteStream(true);
      attachStreamsToElements();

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
      if (!mediaReady) {
        pendingOfferRef.current = payload.offer;
        return;
      }
      try {
        await processIncomingOffer(payload.offer);
      } catch {
        setCallState("failed");
      }
    };

    const handleAnswer = async (payload: {
      roomId?: string;
      answer?: RTCSessionDescriptionInit;
    }) => {
      if (cancelled || payload?.roomId !== roomId || !payload?.answer) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.answer));
        await flushPendingIceCandidates();
      } catch {
        setCallState("failed");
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

    const handlePartnerWantsVideo = (payload: { roomId?: string }) => {
      if (cancelled || payload?.roomId !== roomId) return;
      setPartnerWantsVideo(true);
    };

    const handleVideoUnlocked = (payload: { roomId?: string }) => {
      if (cancelled || payload?.roomId !== roomId) return;
      setIsVideoUnlocked(true);
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((track) => {
          track.enabled = true;
        });
      }
      setIsCameraOff(false);
    };

    // Register listeners synchronously before awaiting getUserMedia so early signals are buffered
    activeSocket.on("webrtc_offer", handleOffer);
    activeSocket.on("webrtc_answer", handleAnswer);
    activeSocket.on("webrtc_ice_candidate", handleIceCandidate);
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
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
        attachStreamsToElements();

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
      } else if (isInitiator) {
        // Allow listen-only peer connection when local mic is denied
        pc.addTransceiver("audio", { direction: "recvonly" });
      }

      mediaReady = true;
      setCallState("connecting");

      if (isInitiator) {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          activeSocket.emit("webrtc_offer", { roomId, offer });
        } catch {
          if (!cancelled) setCallState("failed");
        }
      } else if (pendingOfferRef.current) {
        const queuedOffer = pendingOfferRef.current;
        pendingOfferRef.current = null;
        try {
          await processIncomingOffer(queuedOffer);
        } catch {
          if (!cancelled) setCallState("failed");
        }
      }
    }

    void acquireMediaAndStart();

    return () => {
      cancelled = true;
      activeSocket.off("webrtc_offer", handleOffer);
      activeSocket.off("webrtc_answer", handleAnswer);
      activeSocket.off("webrtc_ice_candidate", handleIceCandidate);
      activeSocket.off("partner_wants_video", handlePartnerWantsVideo);
      activeSocket.off("video_unlocked", handleVideoUnlocked);
      cleanupCall();
    };
  }, [socket, roomId, isInitiator, partnerLeft, attachStreamsToElements, cleanupCall]);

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
    if (!stream) return;
    const nextCameraOff = !isCameraOff;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = !nextCameraOff;
    });
    setIsCameraOff(nextCameraOff);
  }, [isVideoUnlocked, isCameraOff]);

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
