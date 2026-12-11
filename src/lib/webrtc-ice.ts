export function buildIceServers(): RTCIceServer[] {
  const iceServers: RTCIceServer[] = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];

  const turnUrlsRaw = process.env.NEXT_PUBLIC_TURN_URLS?.trim();
  if (turnUrlsRaw) {
    const urls = turnUrlsRaw
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    if (urls.length > 0) {
      const turnServer: RTCIceServer = { urls };
      if (process.env.NEXT_PUBLIC_TURN_USERNAME) {
        turnServer.username = process.env.NEXT_PUBLIC_TURN_USERNAME;
      }
      if (process.env.NEXT_PUBLIC_TURN_CREDENTIAL) {
        turnServer.credential = process.env.NEXT_PUBLIC_TURN_CREDENTIAL;
      }
      iceServers.push(turnServer);
    }
  }

  return iceServers;
}

export function createPeerConnectionConfig(): RTCConfiguration {
  return {
    iceServers: buildIceServers(),
    iceCandidatePoolSize: 4,
  };
}
