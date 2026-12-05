/*
 * LiveKit adapter.
 *
 * The meeting page was written for the Twilio Video SDK. This file gives it the
 * same small API (Twilio.Video.connect / createLocalVideoTrack) on top of
 * LiveKit, so the rest of script.js does not have to change.
 */
(function () {
  const LK = window.LivekitClient;
  if (!LK) {
    console.error("[lk-shim] LiveKit SDK not loaded");
    return;
  }

  const SRC = LK.Track.Source;
  const CQ = LK.ConnectionQuality || {};

  function wrapTrack(lkTrack, source) {
    const w = {
      _lk: lkTrack,
      kind: lkTrack.kind,
      screenShare: source === SRC.ScreenShare || source === SRC.ScreenShareAudio,
      get mediaStreamTrack() {
        return lkTrack.mediaStreamTrack;
      },
      get id() {
        return lkTrack.sid || (lkTrack.mediaStreamTrack ? lkTrack.mediaStreamTrack.id : "");
      },
      attach(el) {
        return el ? lkTrack.attach(el) : lkTrack.attach();
      },
      detach() {
        try {
          const r = lkTrack.detach();
          return Array.isArray(r) ? r : r ? [r] : [];
        } catch (e) {
          return [];
        }
      },
      stop() {
        try {
          lkTrack.stop();
        } catch (e) {}
      },
      enable(v) {
        if (lkTrack.mediaStreamTrack) lkTrack.mediaStreamTrack.enabled = v;
      },
    };

    Object.defineProperty(w, "isEnabled", {
      get() {
        return !!(lkTrack.mediaStreamTrack && lkTrack.mediaStreamTrack.enabled);
      },
      set(v) {
        if (lkTrack.mediaStreamTrack) lkTrack.mediaStreamTrack.enabled = v;
      },
    });

    return w;
  }

  function makeParticipant(lkP, isLocal) {
    const handlers = {};

    const p = {
      _p: lkP,
      identity: lkP.identity,
      sid: lkP.sid,
      isLocal: !!isLocal,
      tracks: new Map(),
      videoTracks: new Map(),
      audioTracks: new Map(),

      on(evt, fn) {
        (handlers[evt] = handlers[evt] || []).push(fn);
      },

      emit(evt, ...args) {
        (handlers[evt] || []).forEach((fn) => {
          try {
            fn(...args);
          } catch (e) {
            console.error("[lk-shim] " + evt, e);
          }
        });
      },

      get audioTrack() {
        if (p.audioTracks.size === 0) return null;
        return { getVolumeLevel: () => lkP.audioLevel || 0 };
      },

      async publishTrack(track) {
        const isWrapped = !!(track && track._lk);
        const lkTrack = isWrapped ? track._lk : track;
        const opts = isWrapped ? {} : { source: SRC.ScreenShare };

        const pub = await lkP.publishTrack(lkTrack, opts);
        const source = opts.source || pub.source;
        const item = { track: wrapTrack(pub.track, source), isSubscribed: true };

        p.tracks.set(pub.trackSid, item);
        if (source === SRC.Microphone) p.audioTracks.set(pub.trackSid, item);
        else p.videoTracks.set(pub.trackSid, item);

        return item;
      },

      async unpublishTrack(track) {
        const lkTrack = track && track._lk ? track._lk : track;
        try {
          await lkP.unpublishTrack(lkTrack);
        } catch (e) {}

        [p.tracks, p.videoTracks, p.audioTracks].forEach((m) => {
          for (const [k, v] of m) {
            if (v.track === track || v.track._lk === lkTrack) m.delete(k);
          }
        });
      },
    };

    return p;
  }

  function addRemotePublication(p, pub) {
    if (!pub.track || !pub.isSubscribed) return;
    const item = { track: wrapTrack(pub.track, pub.source), isSubscribed: true };
    p.tracks.set(pub.trackSid, item);
    if (pub.source === SRC.Microphone) p.audioTracks.set(pub.trackSid, item);
    else p.videoTracks.set(pub.trackSid, item);
  }

  async function connect(token, opts) {
    const url = window.__LK_URL;
    if (!url) throw new Error("LiveKit URL missing");

    const room = new LK.Room({ adaptiveStream: true, dynacast: true });
    await room.connect(url, token);

    const handlers = {};
    const local = makeParticipant(room.localParticipant, true);

    const adapter = {
      _r: room,
      name: (opts && opts.name) || room.name,
      localParticipant: local,
      participants: new Map(),

      on(evt, fn) {
        (handlers[evt] = handlers[evt] || []).push(fn);
      },

      emit(evt, ...args) {
        (handlers[evt] || []).forEach((fn) => fn(...args));
      },

      disconnect() {
        try {
          room.disconnect();
        } catch (e) {}
      },

      // Text/JSON messages between participants (raise hand, camera policy...)
      publishData(obj) {
        try {
          const payload = new TextEncoder().encode(JSON.stringify(obj));
          return room.localParticipant.publishData(payload, { reliable: true });
        } catch (e) {
          console.error("[lk-shim] publishData", e);
        }
      },
    };

    function addParticipant(lkP) {
      if (adapter.participants.has(lkP.identity)) {
        return adapter.participants.get(lkP.identity);
      }
      const p = makeParticipant(lkP, false);
      lkP.trackPublications.forEach((pub) => addRemotePublication(p, pub));
      adapter.participants.set(lkP.identity, p);
      return p;
    }

    room.remoteParticipants.forEach((lkP) => addParticipant(lkP));

    room
      .on(LK.RoomEvent.ParticipantConnected, (lkP) => {
        adapter.emit("participantConnected", addParticipant(lkP));
      })
      .on(LK.RoomEvent.ParticipantDisconnected, (lkP) => {
        const p = adapter.participants.get(lkP.identity);
        if (p) {
          p.emit("disconnected");
          adapter.participants.delete(lkP.identity);
        }
        adapter.emit(
          "participantDisconnected",
          p || { identity: lkP.identity, sid: lkP.sid }
        );
      })
      .on(LK.RoomEvent.TrackSubscribed, (track, pub, lkP) => {
        const p = addParticipant(lkP);
        const item = { track: wrapTrack(track, pub.source), isSubscribed: true };
        p.tracks.set(pub.trackSid, item);
        if (pub.source === SRC.Microphone) p.audioTracks.set(pub.trackSid, item);
        else p.videoTracks.set(pub.trackSid, item);
        p.emit("trackSubscribed", item.track);
      })
      .on(LK.RoomEvent.TrackUnsubscribed, (track, pub, lkP) => {
        const p = adapter.participants.get(lkP.identity);
        if (!p) return;
        const item = p.tracks.get(pub.trackSid);
        if (item) {
          p.emit("trackUnsubscribed", item.track);
          p.tracks.delete(pub.trackSid);
          p.videoTracks.delete(pub.trackSid);
          p.audioTracks.delete(pub.trackSid);
        }
      })
      .on(LK.RoomEvent.ActiveSpeakersChanged, (speakers) => {
        const first = speakers && speakers[0];
        adapter.participants.forEach((p) => {
          p.emit("dominantSpeakerChanged", !!first && first.identity === p.identity);
        });
        if (first && first.identity === room.localParticipant.identity) {
          local.emit("dominantSpeakerChanged", true);
        }
      })
      .on(LK.RoomEvent.ConnectionQualityChanged, (quality, lkP) => {
        const level =
          quality === CQ.Excellent ? 1 : quality === CQ.Good ? 2 : 3;
        const p = adapter.participants.get(lkP.identity);
        if (p) p.emit("networkQualityLevelChanged", level);
      })
      .on(LK.RoomEvent.DataReceived, (payload, lkP) => {
        let text = "";
        try {
          text = new TextDecoder().decode(payload);
        } catch (e) {}
        adapter.emit("dataReceived", {
          text,
          participantIdentity: lkP ? lkP.identity : null,
        });
      })
      .on(LK.RoomEvent.Disconnected, () => {
        adapter.emit("disconnected");
      });

    await room.localParticipant.setCameraEnabled(true, {
      resolution: { width: 640, height: 480, frameRate: 24 },
    });
    await room.localParticipant.setMicrophoneEnabled(true);

    room.localParticipant.trackPublications.forEach((pub) => {
      if (!pub.track) return;
      const item = { track: wrapTrack(pub.track, pub.source), isSubscribed: true };
      local.tracks.set(pub.trackSid, item);
      if (pub.source === SRC.Microphone) local.audioTracks.set(pub.trackSid, item);
      else local.videoTracks.set(pub.trackSid, item);
    });

    return adapter;
  }

  async function createLocalVideoTrack() {
    const t = await LK.createLocalVideoTrack({
      resolution: { width: 640, height: 480, frameRate: 24 },
    });
    return wrapTrack(t, SRC.Camera);
  }

  window.Twilio = { Video: { connect, createLocalVideoTrack } };
})();
