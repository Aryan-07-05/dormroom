"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { createPeerConnectionConfig } from "@/lib/webrtc-ice";
import type { DirectCallType } from "@/types/database";

interface UseDirectFriendCallOptions {
  socket: Socket | null;
  friendshipId: string | null;
  active: boolean;
  isInitiator: boolean;
  callType: DirectCallType;
}

const MAX_ICE_RESTARTS = 2;

export function useDirectFriendCall({
  socket,
  friendshipId,
  active,
  isInitiator,
  callType,
}: UseDirectFriendCallOptions) {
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

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const [localStreamState, setLocalStreamState] = useState<MediaStream | null>(
    null
  );
  const [remoteStreamState, setRemoteStreamState] =
    useState<MediaStream | null>(null);

  const [callState, setCallState] = useState<
    "connecting" | "connected" | "failed" | "disconnected"
  >("connecting");
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(callType === "AUDIO");
  const [hasCameraTrack, setHasCameraTrack] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  // Bind srcObject reliably whenever streams or video DOM mount states change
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
  }, [localStreamState, remoteStreamState, active, isCameraOff, hasCameraTrack]);

  const cleanupCall = useCallback(() => {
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
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;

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
      if (!pc || !socket || !friendshipId || makingOfferRef.current) return;

      try {
        makingOfferRef.current = true;
        const offer = await pc.createOffer(
          iceRestart ? { iceRestart: true } : undefined
        );
        if (pcRef.current !== pc) return;
        await pc.setLocalDescription(offer);
        socket.emit("webrtc_offer", {
          friendshipId,
          offer: pc.localDescription ?? offer,
        });
      } catch {
        setCallState("failed");
      } finally {
        makingOfferRef.current = false;
      }
    },
    [socket, friendshipId]
  );

  useEffect(() => {
    if (!socket || !friendshipId || !active) {
      cleanupCall();
      return;
    }

    const activeSocket = socket;
    const polite = !isInitiator;
    let cancelled = false;

    setCallState("connecting");
    setIsMicMuted(false);
    setIsCameraOff(callType === "AUDIO");
    setHasCameraTrack(false);
    setMediaNotice(null);
    setMediaError(null);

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

    const flushIce = async () => {
      if (!pc.remoteDescription) return;
      const queued = [...pendingIceRef.current];
      pendingIceRef.current = [];
      for (const candidate of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale candidates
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
        activeSocket.emit("webrtc_ice_restart", { friendshipId });
      }
    };

    const answerOffer = async (offer: RTCSessionDescriptionInit) => {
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
      await flushIce();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      activeSocket.emit("webrtc_answer", {
        friendshipId,
        answer: pc.localDescription ?? answer,
      });
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && !cancelled) {
        activeSocket.emit("webrtc_ice_candidate", {
          friendshipId,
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
      if (pc.connectionState === "connected") {
        iceRestartCountRef.current = 0;
        setCallState("connected");
      } else if (pc.connectionState === "connecting") {
        setCallState("connecting");
      } else if (pc.connectionState === "failed") {
        attemptIceRecovery();
      } else if (pc.connectionState === "disconnected") {
        setCallState("connecting");
      } else if (pc.connectionState === "closed") {
        setCallState("disconnected");
      }
    };

    pc.ontrack = (event) => {
      if (cancelled) return;
      const stream = event.streams[0];
      if (stream) {
        stream.getTracks().forEach((track) => {
          if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
            remoteStream.addTrack(track);
          }
        });
      } else if (!remoteStream.getTracks().some((t) => t.id === event.track.id)) {
        remoteStream.addTrack(event.track);
      }
      setRemoteStreamState(new MediaStream(remoteStream.getTracks()));
    };

    const handleOffer = async (payload: {
      friendshipId?: string;
      offer?: RTCSessionDescriptionInit;
    }) => {
      if (
        cancelled ||
        payload?.friendshipId !== friendshipId ||
        !payload?.offer
      ) {
        return;
      }
      if (!mediaReadyRef.current) {
        pendingOfferRef.current = payload.offer;
        return;
      }
      try {
        await answerOffer(payload.offer);
      } catch {
        if (!ignoreOfferRef.current) {
          setCallState("failed");
        }
      }
    };

    const handleAnswer = async (payload: {
      friendshipId?: string;
      answer?: RTCSessionDescriptionInit;
    }) => {
      if (
        cancelled ||
        payload?.friendshipId !== friendshipId ||
        !payload?.answer
      ) {
        return;
      }
      isSettingRemoteAnswerPendingRef.current = true;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.answer));
        await flushIce();
      } catch {
        setCallState("failed");
      } finally {
        isSettingRemoteAnswerPendingRef.current = false;
      }
    };

    const handleIce = async (payload: {
      friendshipId?: string;
      candidate?: RTCIceCandidateInit;
    }) => {
      if (
        cancelled ||
        payload?.friendshipId !== friendshipId ||
        !payload?.candidate
      ) {
        return;
      }
      if (!pc.remoteDescription) {
        pendingIceRef.current.push(payload.candidate);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
      } catch {
        // Ignore stale candidates
      }
    };

    const handleIceRestartSignal = (payload: { friendshipId?: string }) => {
      if (cancelled || payload?.friendshipId !== friendshipId || polite) return;
      void sendRenegotiationOffer(true);
    };

    activeSocket.on("webrtc_offer", handleOffer);
    activeSocket.on("webrtc_answer", handleAnswer);
    activeSocket.on("webrtc_ice_candidate", handleIce);
    activeSocket.on("webrtc_ice_restart", handleIceRestartSignal);

    async function start() {
      let stream: MediaStream | null = null;
      const wantVideo = callType === "VIDEO";

      if (typeof navigator !== "undefined" && navigator.mediaDevices) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
            video: wantVideo
              ? { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }
              : false,
          });
        } catch {
          if (wantVideo) {
            try {
              stream = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: true, noiseSuppression: true },
                video: false,
              });
              if (!cancelled) {
                setMediaNotice("Camera unavailable — switched to audio-only call.");
              }
            } catch {
              if (!cancelled) {
                setMediaError(
                  "Microphone permission denied. You can still listen or use text chat."
                );
              }
            }
          } else if (!cancelled) {
            setMediaError(
              "Microphone permission denied. You can still listen or use text chat."
            );
          }
        }
      }

      if (cancelled) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }

      if (stream) {
        localStreamRef.current = stream;
        setLocalStreamState(stream);
        setHasCameraTrack(stream.getVideoTracks().length > 0);
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
      } else if (!polite) {
        pc.addTransceiver("audio", { direction: "recvonly" });
        if (callType === "VIDEO") {
          pc.addTransceiver("video", { direction: "recvonly" });
        }
      }

      mediaReadyRef.current = true;

      if (!polite) {
        await sendRenegotiationOffer(false);
      } else if (pendingOfferRef.current) {
        const queued = pendingOfferRef.current;
        pendingOfferRef.current = null;
        try {
          await answerOffer(queued);
        } catch {
          if (!cancelled && !ignoreOfferRef.current) setCallState("failed");
        }
      }
    }

    void start();

    return () => {
      cancelled = true;
      activeSocket.off("webrtc_offer", handleOffer);
      activeSocket.off("webrtc_answer", handleAnswer);
      activeSocket.off("webrtc_ice_candidate", handleIce);
      activeSocket.off("webrtc_ice_restart", handleIceRestartSignal);
      cleanupCall();
    };
  }, [
    socket,
    friendshipId,
    active,
    isInitiator,
    callType,
    cleanupCall,
    sendRenegotiationOffer,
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
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextOff = !isCameraOff;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = !nextOff;
    });
    setIsCameraOff(nextOff);
  }, [isCameraOff]);

  return {
    localVideoRef,
    remoteVideoRef,
    remoteAudioRef,
    callState,
    isMicMuted,
    isCameraOff,
    hasCameraTrack,
    mediaNotice,
    mediaError,
    toggleMic,
    toggleCamera,
    cleanupCall,
  };
}
