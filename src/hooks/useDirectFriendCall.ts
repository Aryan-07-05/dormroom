"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { buildIceServers } from "@/lib/webrtc-ice";
import type { DirectCallType } from "@/types/database";

interface UseDirectFriendCallOptions {
  socket: Socket | null;
  friendshipId: string | null;
  active: boolean;
  isInitiator: boolean;
  callType: DirectCallType;
}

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

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const [callState, setCallState] = useState<
    "connecting" | "connected" | "failed" | "disconnected"
  >("connecting");
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(callType === "AUDIO");
  const [hasCameraTrack, setHasCameraTrack] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const attachStreams = useCallback(() => {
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
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;

    pendingIceRef.current = [];
    pendingOfferRef.current = null;
  }, []);

  useEffect(() => {
    if (!socket || !friendshipId || !active) {
      cleanupCall();
      return;
    }

    const activeSocket = socket;
    let cancelled = false;
    setCallState("connecting");
    setIsMicMuted(false);
    setIsCameraOff(callType === "AUDIO");
    setHasCameraTrack(false);
    setMediaNotice(null);
    setMediaError(null);

    const pc = new RTCPeerConnection({ iceServers: buildIceServers() });
    pcRef.current = pc;

    const remoteStream = new MediaStream();
    remoteStreamRef.current = remoteStream;

    let mediaReady = false;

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

    const answerOffer = async (offer: RTCSessionDescriptionInit) => {
      if (cancelled) return;
      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      await flushIce();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      activeSocket.emit("webrtc_answer", { friendshipId, answer });
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && !cancelled) {
        activeSocket.emit("webrtc_ice_candidate", {
          friendshipId,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (cancelled) return;
      if (pc.connectionState === "connected") {
        setCallState("connected");
      } else if (pc.connectionState === "failed") {
        setCallState("failed");
      } else if (
        pc.connectionState === "disconnected" ||
        pc.connectionState === "closed"
      ) {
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
      attachStreams();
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
      if (!mediaReady) {
        pendingOfferRef.current = payload.offer;
        return;
      }
      try {
        await answerOffer(payload.offer);
      } catch {
        setCallState("failed");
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
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.answer));
        await flushIce();
      } catch {
        setCallState("failed");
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

    activeSocket.on("webrtc_offer", handleOffer);
    activeSocket.on("webrtc_answer", handleAnswer);
    activeSocket.on("webrtc_ice_candidate", handleIce);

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
        setHasCameraTrack(stream.getVideoTracks().length > 0);
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
        attachStreams();
      } else if (isInitiator) {
        pc.addTransceiver("audio", { direction: "recvonly" });
      }

      mediaReady = true;

      if (isInitiator) {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          activeSocket.emit("webrtc_offer", { friendshipId, offer });
        } catch {
          if (!cancelled) setCallState("failed");
        }
      } else if (pendingOfferRef.current) {
        const queued = pendingOfferRef.current;
        pendingOfferRef.current = null;
        try {
          await answerOffer(queued);
        } catch {
          if (!cancelled) setCallState("failed");
        }
      }
    }

    void start();

    return () => {
      cancelled = true;
      activeSocket.off("webrtc_offer", handleOffer);
      activeSocket.off("webrtc_answer", handleAnswer);
      activeSocket.off("webrtc_ice_candidate", handleIce);
      cleanupCall();
    };
  }, [socket, friendshipId, active, isInitiator, callType, attachStreams, cleanupCall]);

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
