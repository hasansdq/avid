"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PeerRecovery } from "./peer-recovery";
import { io, type Socket } from "socket.io-client";
import { applySenderQuality, canRetuneQuality } from "./sender-quality";
import { EarlyIce, PeerSession, receivedMedia, parseStreamIce } from "./peer-session";
import { uploadWithProgress } from "@/lib/upload-client";

/**
 * اتصال بلادرنگ کلاس آنلاین — سرویس سیگنالینگ socket.io.
 *
 * آدرس و مسیر اتصال از متغیرهای NEXT_PUBLIC می‌آیند (در بیلد جایگزین می‌شوند):
 *  • پیش‌فرض محیط توسعه: «/?XTransformPort=3005» — روتینگ گیت‌وی سندباکس
 *  • بیلد استقرار (Docker + Apache/nginx): «/» با مسیر /stream-socket
 */
const SOCKET_URI =
  process.env.NEXT_PUBLIC_STREAM_SOCKET_URI ?? "/?XTransformPort=3005";
const SOCKET_PATH =
  process.env.NEXT_PUBLIC_STREAM_SOCKET_PATH ?? "/socket.io";

/* ------------------------------------------------------------------ */
/*  WebRTC helpers                                                     */
/* ------------------------------------------------------------------ */

interface IceConfiguration extends RTCConfiguration {
  turnConfigured: boolean;
  expiresAt: number;
}

/** قید ویدئوی کم‌مصرف استاد — 480p@15fps (پهنای باند محدود کلاس آنلاین) */
const HOST_VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  width: { ideal: 640 },
  height: { ideal: 480 },
  frameRate: { ideal: 15 },
};

import type {
  ChatFile,
  ChatMsg,
  MediaRequest,
  MediaRequestKind,
  QualityMode,
  RemotePublisher,
  RoomUser,
  StreamRole,
} from "@/components/stream/types";

export interface UseStreamRoomOptions {
  streamId: string;
  role: StreamRole;
}

export interface UseStreamRoom {
  connStatus: "connecting" | "connected" | "error";
  connError: string | null;
  mediaError: string | null;
  me: { name: string; role: StreamRole } | null;
  roomStatus: "scheduled" | "live" | "ended";
  hostOnline: boolean;
  users: RoomUser[];
  chat: ChatMsg[];
  kicked: boolean;
  granted: boolean;
  /** نوع آخرین درخواست رسانه‌ی خودم — پس از اجازه، پخش با همان حالت شروع می‌شود */
  requestedKind: MediaRequestKind;
  /** درخواست رسانه فرستاده شده و پاسخ استاد هنوز نرسیده */
  requestPending: boolean;
  mediaRequests: MediaRequest[];
  remotePublishers: RemotePublisher[];
  publishing: boolean;
  screenSharing: boolean;
  micMuted: boolean;
  camOff: boolean;
  localStream: MediaStream | null;
  quality: QualityMode;
  setQuality: (mode: QualityMode) => void;
  /** گفتگو برای دانشجوها قفل است (توسط میزبان) — میزبان همیشه می‌تواند بنویسد */
  chatLocked: boolean;
  /** زمان آخرین پیام «زنده»‌ی میزبان (نه تاریخچه‌ی ورود) — مبنای بازشدن
   *  خودکار پنل گفتگوی دانشجو */
  liveHostMsgTs: number | null;
  /** ارسال پیام چت (با فایل پیوست اختیاری — فقط میزبان)؛
   *  خطای سرور (مثلاً گفتگوی قفل) به‌صورت متن برمی‌گردد، null یعنی موفق */
  sendChat: (text: string, file?: ChatFile) => Promise<string | null>;
  /** قفل/بازکردن گفتگو برای دانشجوها (فقط میزبان) */
  toggleChatLock: () => void;
  /** بارگذاری فایل پیوست چت (فقط میزبان) — با رویداد درصد پیشرفت اختیاری؛
   *  در صورت خطا متن خطا برمی‌گردد */
  uploadChatFile: (
    file: File,
    onProgress?: (percent: number) => void,
  ) => Promise<ChatFile | string>;
  requestMedia: (kind: MediaRequestKind) => void;
  respondMedia: (userId: string, grant: boolean) => void;
  revokeMedia: (userId: string) => void;
  /** پایان داوطلبانه‌ی صحبت توسط خود دانشجو — پخش قطع و اجازه آزاد می‌شود
   *  تا آیکون «دست» برای درخواست دوباره برگردد */
  releaseMedia: () => void;
  kickUser: (userId: string) => Promise<void>;
  startBroadcast: (mode: "av" | "audio") => Promise<void>;
  toggleScreenShare: () => Promise<void>;
  toggleMic: () => void;
  toggleCam: () => void;
  stopPublishing: () => void;
  endStream: () => Promise<void>;
  leaveRoom: () => void;
}

/** وضعیت خام اشتراک به یک ناشر دور */
interface RemoteSub {
  pc: RTCPeerConnection;
  session: PeerSession;
  state: "connecting" | "live" | "error";
  error?: string;
  monitor?: ReturnType<typeof setInterval>;
  deadline?: ReturnType<typeof setTimeout>;
  name: string;
  role: StreamRole;
  userId: string | null;
  camStream: MediaStream | null;
  screenStream: MediaStream | null;
  audioTrack: MediaStreamTrack | null;
}

/** اتصال ناشر به یک بیننده */
interface ViewerEntry {
  pc: RTCPeerConnection;
  session: PeerSession;
  quality: QualityMode;
}

export function useStreamRoom(
  options: UseStreamRoomOptions
): UseStreamRoom {
  const { streamId, role } = options;

  const [connStatus, setConnStatus] = useState<
    "connecting" | "connected" | "error"
  >("connecting");
  const [connError, setConnError] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [me, setMe] = useState<{ name: string; role: StreamRole } | null>(null);
  const [roomStatus, setRoomStatus] = useState<
    "scheduled" | "live" | "ended"
  >("scheduled");
  const [hostOnline, setHostOnline] = useState(false);
  const [users, setUsers] = useState<RoomUser[]>([]);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [kicked, setKicked] = useState(false);
  const [granted, setGranted] = useState(false);
  const [requestedKind, setRequestedKind] = useState<MediaRequestKind>("audio");
  const [requestPending, setRequestPending] = useState(false);
  const [mediaRequests, setMediaRequests] = useState<MediaRequest[]>([]);
  const [remotePublishers, setRemotePublishers] = useState<
    RemotePublisher[]
  >([]);
  const [publishing, setPublishing] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(true);
  const cameraPending = useRef(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [quality, setQualityState] = useState<QualityMode>("full");
  /** گفتگو برای دانشجوها قفل است؟ (وضعیت اتاق — از join ack و رویداد chat:locked) */
  const [chatLocked, setChatLocked] = useState(false);
  /** زمان آخرین پیام زنده‌ی میزبان — فقط از رویداد بلادرنگ chat، نه تاریخچه */
  const [liveHostMsgTs, setLiveHostMsgTs] = useState<number | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const roleRef = useRef<StreamRole>(role);
  const kickedRef = useRef(false);
  /** آینه‌ی chatLocked برای toggleChatLock (به‌روزرسانی هم‌زمان با state) */
  const chatLockedRef = useRef(false);

  useEffect(() => {
    chatLockedRef.current = chatLocked;
  }, [chatLocked]);

  useEffect(() => {
    roleRef.current = role;
  }, [role]);

  /** آینه‌ی publishing برای event handlerها — اعلام دوباره‌ی پخش پس از اتصال مجدد */
  const publishingRef = useRef(false);

  useEffect(() => {
    publishingRef.current = publishing;
  }, [publishing]);

  /** رسانه‌ی محلی ناشر (دوربین/میکروفون + صفحه) */
  const localMediaRef = useRef<{
    camStream: MediaStream | null;
    screenStream: MediaStream | null;
  }>({ camStream: null, screenStream: null });

  /** اتصال‌های ناشر → بیننده‌ها (وقتی خودم ناشرم) */
  const viewersRef = useRef<Map<string, ViewerEntry>>(new Map());
  /** اتصال‌های بیننده → ناشرهای دور */
  const subsRef = useRef<Map<string, RemoteSub>>(new Map());
  const qualityRef = useRef<QualityMode>("full");
  const earlyIceRef = useRef(new EarlyIce());
  const knownPublishersRef = useRef(new Map<string, string>());
  const offerTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const rtcConfigRef = useRef<IceConfiguration | null>(null);
  const rtcRequestRef = useRef<Promise<IceConfiguration> | null>(null);
  const incoming = useRef(new PeerRecovery());
  const outgoing = useRef(new PeerRecovery());
  const roomEpoch = useRef(0);
  const offerEpochs = useRef(new Map<string, number>());
  const viewerEpochs = useRef(new Map<string, number>());

  const ensureRtcConfig = useCallback(async () => {
    if (rtcConfigRef.current && rtcConfigRef.current.expiresAt > Date.now() + 120_000)
      return rtcConfigRef.current;
    if (rtcRequestRef.current) return rtcRequestRef.current;
    const request = (async () => {
      const response = await fetch(`/api/streams/${encodeURIComponent(streamId)}`, {
        cache: "no-store", signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error("دریافت تنظیمات انتقال رسانه ممکن نشد.");
      const data = await response.json();
      if (!data.canJoin || !data.iceConfig?.iceServers)
        throw new Error("اجازهٔ دریافت رسانهٔ این کلاس وجود ندارد.");
      rtcConfigRef.current = data.iceConfig as IceConfiguration;
      return rtcConfigRef.current;
    })();
    rtcRequestRef.current = request;
    try { return await request; }
    finally { if (rtcRequestRef.current === request) rtcRequestRef.current = null; }
  }, [streamId]);

  const mediaFailure = useCallback((operation: string, error: unknown) => {
    // Never log SDP, candidate IP addresses or TURN credentials.
    console.warn("[stream-media]", operation, error instanceof Error ? error.name : "Error");
  }, []);

  const closeOutgoing = useCallback(() => {
    outgoing.current.clear();
    viewerEpochs.current.clear();
    for (const [from, entry] of viewersRef.current) {
      entry.session.close();
      earlyIceRef.current.retire(`${from}:${entry.session.id}`);
    }
    viewersRef.current.clear();
  }, []);

  /* ———————————— ابزارهای پایه ———————————— */

  const emitSignal = useCallback(
    (to: string, kind: string, payload: unknown) => {
      if (socketRef.current?.connected)
        socketRef.current.emit("signal", { streamId, to, kind, payload });
    },
    [streamId]
  );

  /** توقف همه‌ی trackهای محلی (بدون اعلام publish) */
  const stopLocalMedia = useCallback(() => {
    const { camStream, screenStream } = localMediaRef.current;
    for (const t of camStream?.getTracks() ?? []) t.stop();
    for (const t of screenStream?.getTracks() ?? []) t.stop();
    localMediaRef.current = { camStream: null, screenStream: null };
    setLocalStream(null);
    setScreenSharing(false);
    setMicMuted(false);
    setCamOff(true);
  }, []);

  /** همگام‌سازی state نمایشی از روی وضعیت خام subsRef */
  const syncPublisherState = useCallback(() => {
    setRemotePublishers(
      Array.from(subsRef.current.entries()).map(([socketId, sub]) => {
        const mainTracks =
          sub.screenStream?.getVideoTracks() ??
          sub.camStream?.getVideoTracks() ??
          [];
        // استاد «فقط صدا» پخش می‌کند؟ — بدون ویدئو، main فقط صدا می‌شود تا
        // <video> صدا را پخش کند (در غیر این صورت کلاس بی‌صدا می‌شد).
        const main =
          mainTracks.length > 0
            ? new MediaStream([
                ...mainTracks,
                ...(sub.audioTrack ? [sub.audioTrack] : []),
              ])
            : sub.audioTrack
              ? new MediaStream([sub.audioTrack])
              : null;
        const pipTracks = sub.screenStream
          ? (sub.camStream?.getVideoTracks() ?? [])
          : [];
        const pip = pipTracks.length > 0 ? new MediaStream(pipTracks) : null;
        return {
          socketId,
          userId: sub.userId,
          role: sub.role,
          name: sub.name,
          main,
          pip,
          state: sub.state,
          error: sub.error,
        };
      })
    );
  }, []);

  /** بستن یک اشتراک (توقف ناشر/خروج او) */
  const dropSubscription = useCallback((publisherSocketId: string) => {
    clearTimeout(offerTimersRef.current.get(publisherSocketId));
    offerTimersRef.current.delete(publisherSocketId);
    const sub = subsRef.current.get(publisherSocketId);
    if (sub) {
      try {
        clearInterval(sub.monitor);
        clearTimeout(sub.deadline);
        sub.session.close();
        earlyIceRef.current.retire(`${publisherSocketId}:${sub.session.id}`);
      } catch {
        /* بسته */
      }
      subsRef.current.delete(publisherSocketId);
    }
    setRemotePublishers((prev) =>
      prev.filter((p) => p.socketId !== publisherSocketId)
    );
  }, []);

  /** درخواست اشتراک از یک ناشر با کیفیت فعلی */
  const subscribeTo = useCallback(
    function request(publisherSocketId: string, name = "") {
      if (!socketRef.current?.connected) return;
      incoming.current.cancel(publisherSocketId);
      knownPublishersRef.current.set(publisherSocketId, name);
      clearTimeout(offerTimersRef.current.get(publisherSocketId));
      offerTimersRef.current.set(publisherSocketId, setTimeout(() => {
        const error = "پاسخ اتصال دریافت نشد. در حال اتصال مجدد…";
        incoming.current.schedule(publisherSocketId, () => {
          if (knownPublishersRef.current.has(publisherSocketId)) request(publisherSocketId, name);
        });
        setRemotePublishers((prev) => prev.map((p) => p.socketId === publisherSocketId
          ? { ...p, state: "error", error } : p));
      }, 30_000));
      socketRef.current?.emit("subscribe-request", {
        streamId,
        publisherId: publisherSocketId,
        quality: qualityRef.current,
      });
      setRemotePublishers((prev) => {
        const exists = prev.some((p) => p.socketId === publisherSocketId);
        if (exists) return prev;
        return [
          ...prev,
          {
            socketId: publisherSocketId,
            userId: null,
            name,
            main: null,
            pip: null,
            state: "connecting" as const,
          },
        ];
      });
    },
    [streamId]
  );

  /* ———————————— سمت بیننده: offer ناشر ———————————— */

  const recoverSubscription = useCallback((from: string) => {
    incoming.current.schedule(from, () => {
      const name = knownPublishersRef.current.get(from);
      if (name !== undefined) subscribeTo(from, name);
    });
  }, [subscribeTo]);

  /** An offer owns one PC, queue and media watchdog until explicitly replaced. */
  const handleRemoteOffer = useCallback(async (from: string, fromName: string, payload: unknown, publisherRole: StreamRole = "host", publisherUserId: string | null = null) => {
    const data = payload as { sdp?: RTCSessionDescriptionInit; sessionId?: string;
      meta?: { cam?: string | null; screen?: string | null } } | null;
    if (!data?.sdp || data.sdp.type !== "offer" || typeof data.sdp.sdp !== "string" || data.sdp.sdp.length > 131072) return;
    if (data.sessionId && (typeof data.sessionId !== "string" || data.sessionId.length > 128)) return;
    const id = data.sessionId || `legacy-${from}`;
    if (subsRef.current.get(from)?.session.id === id && data.sessionId) return;
    const epoch = (offerEpochs.current.get(from) ?? 0) + 1;
    offerEpochs.current.set(from, epoch);
    const lifetime = roomEpoch.current;
    try {
      const config = await ensureRtcConfig();
      if (lifetime !== roomEpoch.current || offerEpochs.current.get(from) !== epoch) return;
      incoming.current.cancel(from);
      dropSubscription(from);
      const pc = new RTCPeerConnection(config);
      const session = new PeerSession(id, pc, mediaFailure);
      const sub: RemoteSub = { pc, session, name: fromName, role: publisherRole, userId: publisherUserId, camStream: null,
        screenStream: null, audioTrack: null, state: "connecting" };
      subsRef.current.set(from, sub);
      const current = () => subsRef.current.get(from) === sub;
      const meta = data.meta ?? {};
      for (const c of earlyIceRef.current.take(`${from}:${id}`)) session.addIce(c);
      pc.onicecandidate = (ev) => {
        if (ev.candidate && current()) emitSignal(from, "ice", {
          ...ev.candidate.toJSON(), ...(data.sessionId ? { sessionId: id } : {}),
        });
      };
      pc.onicecandidateerror = () => {
        if (current()) console.warn("[stream-media] ICE server could not be reached");
      };
      pc.ontrack = (ev) => {
        if (!current()) return;
        const track = ev.track;
        if (track.kind === "audio") sub.audioTrack = track;
        else if (meta.screen && ev.streams[0]?.id === meta.screen)
          sub.screenStream = new MediaStream([track]);
        else sub.camStream = new MediaStream([track]);
        syncPublisherState(); // Still connecting: an ontrack event is not proof of received frames.
      };
      const fail = () => {
        if (!current()) return;
        sub.state = "error";
        sub.error = config.turnConfigured
          ? "ارتباط صدا و تصویر قطع شد. در حال اتصال مجدد…"
          : "ارتباط مستقیم صدا و تصویر برقرار نشد؛ سرویس انتقال رسانه تنظیم نشده است. در حال تلاش مجدد…";
        recoverSubscription(from);
        syncPublisherState();
      };
      pc.onconnectionstatechange = () => {
        if (!current()) return;
        if (pc.connectionState === "failed") fail();
        else if (pc.connectionState !== "connected") {
          sub.state = "connecting";
          clearTimeout(sub.deadline);
          sub.deadline = setTimeout(fail, 30_000);
          syncPublisherState();
        }
      };
      let checking = false;
      sub.monitor = setInterval(async () => {
        if (!current() || checking) return;
        if (pc.connectionState !== "connected") return;
        checking = true;
        try {
          const needsVideo = !!(sub.camStream?.getVideoTracks().length || sub.screenStream?.getVideoTracks().length);
          const ready = await receivedMedia(await pc.getStats(), needsVideo);
          if (current() && ready && pc.connectionState === "connected" && sub.state !== "live") {
            incoming.current.reset(from);
            clearTimeout(sub.deadline);
            // اتصال برقرار شد — تایمر «پاسخ دریافت نشد» دیگر نباید خطا بدهد
            clearTimeout(offerTimersRef.current.get(from));
            offerTimersRef.current.delete(from);
            sub.state = "live"; sub.error = undefined;
            syncPublisherState();
          }
        } catch (error) { if (current()) mediaFailure("media-stats", error); }
        finally { checking = false; }
      }, 1000);
      sub.deadline = setTimeout(fail, 30_000);
      await session.setRemote(data.sdp);
      if (!current()) return;
      await pc.setLocalDescription(await pc.createAnswer());
      if (!current()) return;
      emitSignal(from, "answer", { sdp: pc.localDescription,
        ...(data.sessionId ? { sessionId: id } : {}) });
      syncPublisherState();
    } catch (error) {
      if (lifetime === roomEpoch.current && offerEpochs.current.get(from) === epoch) {
        mediaFailure("accept-offer", error);
        recoverSubscription(from);
      }
    }
  }, [ensureRtcConfig, dropSubscription, emitSignal, mediaFailure, syncPublisherState, recoverSubscription]);

  const rebuildViewer = useCallback(async function rebuild(viewerSocketId: string, quality: QualityMode, retuneOnly = false): Promise<void> {
    outgoing.current.cancel(viewerSocketId);
    const epoch = (viewerEpochs.current.get(viewerSocketId) ?? 0) + 1;
    viewerEpochs.current.set(viewerSocketId, epoch);
    const lifetime = roomEpoch.current;
    try {
      const config = await ensureRtcConfig();
      if (lifetime !== roomEpoch.current || viewerEpochs.current.get(viewerSocketId) !== epoch) return;
      const old = viewersRef.current.get(viewerSocketId);
      if (retuneOnly && old && canRetuneQuality(old.pc, old.quality, quality, [
        ...(localMediaRef.current.camStream?.getTracks() ?? []),
        ...(localMediaRef.current.screenStream?.getVideoTracks() ?? []),
      ]) && await applySenderQuality(old.pc, quality)) {
        if (viewersRef.current.get(viewerSocketId) === old) old.quality = quality;
        return;
      }
      if (lifetime !== roomEpoch.current || viewerEpochs.current.get(viewerSocketId) !== epoch) return;
      if (old) {
        old.session.close();
        earlyIceRef.current.retire(`${viewerSocketId}:${old.session.id}`);
      }
      const { camStream, screenStream } = localMediaRef.current;
      if (!camStream && !screenStream) return;
      const pc = new RTCPeerConnection(config);
      const id = crypto.randomUUID();
      const session = new PeerSession(id, pc, mediaFailure);
      const entry: ViewerEntry = { pc, session, quality };
      viewersRef.current.set(viewerSocketId, entry);
      const current = () => viewersRef.current.get(viewerSocketId) === entry;
      pc.onicecandidate = (ev) => {
        if (ev.candidate && current()) emitSignal(viewerSocketId, "ice", {
          ...ev.candidate.toJSON(), sessionId: id,
        });
      };
      pc.onconnectionstatechange = () => {
        if (!current()) return;
        if (pc.connectionState === "connected") outgoing.current.reset(viewerSocketId);
        if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
          // Give the receiver first chance to resubscribe to avoid simultaneous offers.
          outgoing.current.schedule(viewerSocketId, () => {
            if (current() && pc.connectionState !== "connected" && socketRef.current?.connected)
              void rebuild(viewerSocketId, entry.quality);
          }, pc.connectionState === "failed" ? 5000 : 10000);
        }
      };
      const wantVideo = quality !== "audio";
      for (const t of camStream?.getTracks() ?? [])
        if (wantVideo || t.kind === "audio") pc.addTrack(t, camStream!);
      if (wantVideo) for (const t of screenStream?.getVideoTracks() ?? []) pc.addTrack(t, screenStream!);
      await pc.setLocalDescription(await pc.createOffer());
      if (!current()) return;
      // Send SDP before bitrate work so candidate events never have to wait on it.
      emitSignal(viewerSocketId, "offer", { sdp: pc.localDescription, sessionId: id,
        quality, meta: { cam: camStream?.id ?? null, screen: screenStream?.id ?? null } });
      await applySenderQuality(pc, quality);
    } catch (error) {
      if (lifetime === roomEpoch.current && viewerEpochs.current.get(viewerSocketId) === epoch) {
        mediaFailure("create-offer", error);
        outgoing.current.schedule(viewerSocketId, () => {
          if (viewerEpochs.current.get(viewerSocketId) === epoch && socketRef.current?.connected)
            void rebuild(viewerSocketId, quality);
        });
      }
    }
  }, [ensureRtcConfig, emitSignal, mediaFailure]);

  const rebuildAllViewers = useCallback(async () => {
    const entries = Array.from(viewersRef.current.entries());
    for (const [viewerSocketId, entry] of entries) {
      await rebuildViewer(viewerSocketId, entry.quality);
    }
  }, [rebuildViewer]);

  /* ———————————— اتصال و رویدادهای سرویس ———————————— */

  useEffect(() => {
    const socket = io(SOCKET_URI, {
      path: SOCKET_PATH,
      // «polling» پیش از «websocket»: handshake همیشه با HTTP برقرار می‌شود و
      // بعد در صورت پشتیبانی پروکسی، به websocket ارتقاا می‌یابد. ترتیب
      // قبلی (websocket اول) در سرورهایی که Upgrade را پاس نمی‌دهند هرگز
      // fallback نمی‌کرد و صفحه در «اتصال...» گیر می‌کرد.
      // tryAllTransports: اگر upgrade/اولین transport شکست خورد، بقیه را
      // امتحان می‌کند (پیش‌فرض خاموش است).
      transports: ["polling", "websocket"],
      tryAllTransports: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
      timeout: 10000,
    });
    socketRef.current = socket;

    let joinTimer: ReturnType<typeof setTimeout>;
    const requestJoin = () => {
      clearTimeout(joinTimer);
      joinTimer = setTimeout(() => {
        if (socket.connected) socket.disconnect().connect();
      }, 15000);
      socket.emit(
        "join",
        { streamId },
        (res: {
          ok: boolean;
          error?: string;
          me?: { userId: string | null; name: string; role: StreamRole };
          room?: {
            status: "scheduled" | "live" | "ended";
            hostOnline: boolean;
            users: RoomUser[];
            publishers: string[];
            granted: boolean;
            chatLocked?: boolean;
            chat: ChatMsg[];
          };
        }) => {
          clearTimeout(joinTimer);
          if (!res?.ok) {
            setConnStatus("error");
            setConnError(res?.error ?? "ورود به کلاس ممکن نشد.");
            socket.disconnect();
            return;
          }
          setConnStatus("connected");
          setConnError(null);
          setMe(res.me ? { name: res.me.name, role: res.me.role } : null);
          setRoomStatus(res.room?.status ?? "scheduled");
          setHostOnline(!!res.room?.hostOnline);
          setUsers(res.room?.users ?? []);
          setChat(res.room?.chat ?? []);
          setGranted(!!res.room?.granted);
          setChatLocked(!!res.room?.chatLocked);
          for (const oldId of knownPublishersRef.current.keys()) {
            if (!res.room?.publishers?.includes(oldId)) {
              knownPublishersRef.current.delete(oldId); dropSubscription(oldId);
            }
          }
          for (const pubId of res.room?.publishers ?? []) {
            if (pubId !== socket.id) subscribeTo(pubId);
          }

          // اتصال مجدد (شبکه/اسلیپ مرورگر/HMR): اگر از قبل در حال پخش بودیم،
          // پخش را در سرویس دوباره اعلام می‌کنیم — publishers سمت سرویس با
          // قطع سوکت قبلی پاک شده و بدون این اعلام، بیننده‌ها تصویر را
          // برای همیشه در انتظار می‌مانند.
          if (
            publishingRef.current &&
            (localMediaRef.current.camStream || localMediaRef.current.screenStream)
          ) {
            socket.emit("publish", { streamId, active: true });
            if (roleRef.current === "host") {
              socket.emit("host:live", { streamId });
            }
          }
        }
      );
    };

    socket.on("connect", () => {
      requestJoin();
      // دانشجو: ثبت حضور در دیتابیس (منبع گزارش اکسل مدیر)
      if (roleRef.current === "student" && !kickedRef.current) {
        void fetch(`/api/streams/${streamId}/join`, { method: "POST" }).catch(
          () => {}
        );
      }
    });

    socket.on("disconnect", (reason) => {
      clearTimeout(joinTimer);
      incoming.current.clear();
      outgoing.current.clear();
      roomEpoch.current++;
      for (const entry of viewersRef.current.values()) entry.session.close();
      viewersRef.current.clear(); viewerEpochs.current.clear();
      for (const from of Array.from(subsRef.current.keys())) dropSubscription(from);
      offerEpochs.current.clear(); earlyIceRef.current.clear();
      for (const timer of offerTimersRef.current.values()) clearTimeout(timer);
      offerTimersRef.current.clear();
      if (reason === "io server disconnect") {
        setConnStatus("error");
        setConnError("اتصال توسط سرویس کلاس بسته شد. وضعیت ورود به حساب را بررسی کنید.");
      } else if (reason !== "io client disconnect") setConnStatus("connecting");
    });

    socket.on("connect_error", (err: Error) => {
      setConnStatus("error");
      const reason = err?.message ? ` (${err.message})` : "";
      setConnError(
        `ارتباط با سرویس کلاس برقرار نشد${reason} — در حال تلاش مجدد...`
      );
    });

    // تلاش مجدد — وضعیت به «در حال اتصال» برمی‌گردد تا کاربر ببیند تلاش ادامه دارد
    const reconnecting = () => setConnStatus("connecting");
    socket.io.on("reconnect_attempt", reconnecting);

    /* — حضور اعضا — */
    socket.on(
      "user-joined",
      (data: {
        userId: string | null;
        name: string;
        admin?: boolean;
        role: StreamRole;
        granted?: boolean;
      }) => {
        setUsers((prev) => {
          if (data.userId) {
            if (prev.some((u) => u.userId === data.userId)) {
              // به‌روزرسانی نام/نشان عضو موجود (مثلاً سوکت دوم همان کاربر)
              return prev.map((u) =>
                u.userId === data.userId
                  ? {
                      ...u,
                      name: data.name,
                      admin: data.admin,
                      role: data.role,
                      granted: data.granted,
                    }
                  : u
              );
            }
          } else if (prev.some((u) => u.role === "host")) {
            return prev;
          }
          return [
            ...prev,
            {
              socketId: "",
              userId: data.userId,
              name: data.name,
              admin: data.admin,
              role: data.role,
              granted: data.granted,
            },
          ];
        });
      }
    );

    socket.on(
      "user-left",
      (data: { socketId?: string; userId: string | null; name: string; kicked?: boolean }) => {
        if (data.socketId) {
          const id = data.socketId;
          outgoing.current.reset(id);
          viewerEpochs.current.delete(id);
          viewersRef.current.get(id)?.session.close();
          viewersRef.current.delete(id);
        }
        setUsers((prev) => {
          if (data.userId) {
            return prev.filter((u) => u.userId !== data.userId);
          }
          // استاد خارج شد — یک ردیف استاد را بردار
          const idx = prev.findIndex((u) => u.role === "host");
          if (idx < 0) return prev;
          return prev.filter((_, i) => i !== idx);
        });
        if (data.userId) {
          setMediaRequests((prev) =>
            prev.filter((r) => r.userId !== data.userId)
          );
        }
      }
    );

    /* — تغییر اجازه‌ی «فقط صدا»ی دانشجو (تایید/بازپس‌گیری استاد) —
     *  فهرست حاضران را به‌روز می‌کند تا دکمه‌ی «قطع صدا»ی استاد دقیق باشد */
    socket.on(
      "user-grant-changed",
      (data: { userId?: string; granted?: boolean }) => {
        if (typeof data?.userId !== "string") return;
        setUsers((prev) =>
          prev.map((u) =>
            u.userId === data.userId
              ? { ...u, granted: data.granted === true }
              : u
          )
        );
      }
    );

    /* — چت — */
    socket.on("chat", (msg: ChatMsg) => {
      setChat((prev) => [...prev.slice(-80), msg]);
      // پیام زنده‌ی میزبان (نه تاریخچه‌ی join) — مبنای بازشدن خودکار پنل دانشجو
      if (msg.role === "host") setLiveHostMsgTs(msg.ts);
    });

    /* — قفل گفتگو — */
    socket.on("chat:locked", (data: { locked?: boolean }) => {
      setChatLocked(data?.locked === true);
    });

    /* — چرخه‌ی ناشرها — */
    socket.on(
      "publisher-changed",
      (data: {
        publisherId: string;
        userId: string | null;
        name: string;
        active: boolean;
      }) => {
        if (data.active) {
          setRemotePublishers((prev) =>
            prev.map((p) =>
              p.socketId === data.publisherId
                ? { ...p, name: data.name, userId: data.userId }
                : p
            )
          );
          if (data.publisherId !== socket.id) {
            subscribeTo(data.publisherId, data.name);
          }
          if (data.userId === null) setHostOnline(true);
        } else {
          incoming.current.reset(data.publisherId);
          knownPublishersRef.current.delete(data.publisherId);
          offerEpochs.current.set(data.publisherId, (offerEpochs.current.get(data.publisherId) ?? 0) + 1);
          dropSubscription(data.publisherId);
          if (data.userId === null) setHostOnline(false);
        }
      }
    );

    socket.on("stream:live", () => setRoomStatus("live"));
    socket.on("stream:ended", () => {
      incoming.current.clear();
      closeOutgoing();
      for (const timer of offerTimersRef.current.values()) clearTimeout(timer);
      offerTimersRef.current.clear();
      setRoomStatus("ended");
      roomEpoch.current++;
      knownPublishersRef.current.clear();
      setHostOnline(false);
      for (const pubId of Array.from(subsRef.current.keys())) {
        dropSubscription(pubId);
      }
    });
    socket.on("host:offline", () => setHostOnline(false));

    /* — سیگنالینگ رسانه — */
    socket.on(
      "signal",
      (data: { from: string; fromName?: string; fromRole?: StreamRole; fromUserId?: string | null; kind: string; payload: unknown }) => {
        if (data.kind === "offer") {
          void handleRemoteOffer(
            data.from,
            data.fromName ?? "",
            data.payload,
            data.fromRole ?? "host",
            data.fromUserId ?? null
          );
        } else if (data.kind === "answer") {
          const entry = viewersRef.current.get(data.from);
          const payload = data.payload as { sdp?: RTCSessionDescriptionInit; sessionId?: string } | null;
          if (entry && entry.pc.signalingState === "have-local-offer" && payload?.sdp?.type === "answer" &&
              (!payload.sessionId || payload.sessionId === entry.session.id)) {
            void entry.session.setRemote(payload.sdp).then(async () => {
              if (viewersRef.current.get(data.from) === entry)
                await applySenderQuality(entry.pc, entry.quality);
            }).catch((error) => {
              if (viewersRef.current.get(data.from) !== entry) return;
              mediaFailure("accept-answer", error);
              outgoing.current.schedule(data.from, () => {
                if (viewersRef.current.get(data.from) === entry && socket.connected)
                  void rebuildViewer(data.from, entry.quality);
              });
            });
          }
        } else if (data.kind === "ice") {
          const parsed = parseStreamIce(data.payload);
          if (!parsed) return;
          const cand = parsed.candidate;
          const outgoing = viewersRef.current.get(data.from)?.session;
          const incoming = subsRef.current.get(data.from)?.session;
          const id = parsed.sessionId;
          const target = id ? [outgoing, incoming].find((p) => p?.id === id) : outgoing ?? incoming;
          if (target) target.addIce(cand);
          else earlyIceRef.current.push(`${data.from}:${id || `legacy-${data.from}`}`, cand);
        }
      }
    );

    socket.on(
      "subscribe-request",
      (data: { viewerSocketId: string; viewerName?: string; quality?: QualityMode }) => {
        const q: QualityMode =
          data.quality === "low" || data.quality === "audio"
            ? data.quality
            : "full";
        void rebuildViewer(data.viewerSocketId, q, true);
      }
    );

    /* — اجازه‌ی رسانه‌ی دانشجو — */
    socket.on(
      "media:request",
      (data: { userId: string; name: string; kind?: MediaRequestKind }) => {
        const kind: MediaRequestKind = data.kind === "audio" ? "audio" : "av";
        setMediaRequests((prev) => {
          const existing = prev.find((r) => r.userId === data.userId);
          if (!existing) {
            return [
              ...prev,
              { userId: data.userId, name: data.name, kind, ts: Date.now() },
            ];
          }
          // درخواست دوباره — نوع/زمان تازه (مثلاً اول صدا، بعد تصویر)
          if (existing.kind === kind) return prev;
          return prev.map((r) =>
            r.userId === data.userId ? { ...r, kind, ts: Date.now() } : r
          );
        });
      }
    );
    socket.on("media:granted", () => {
      setGranted(true);
      setRequestPending(false);
    });
    socket.on("media:denied", () => {
      setGranted(false);
      setRequestPending(false);
    });
    socket.on("media:revoked", () => {
      setGranted(false);
      closeOutgoing();
      stopLocalMedia();
      socket.emit("publish", { streamId, active: false });
      publishingRef.current = false;
      setPublishing(false);
    });

    /* — اخراج — */
    socket.on("kicked", () => {
      kickedRef.current = true;
      closeOutgoing(); stopLocalMedia(); publishingRef.current = false; setPublishing(false);
      setKicked(true);
      setHostOnline(false);
      for (const pubId of Array.from(subsRef.current.keys())) {
        dropSubscription(pubId);
      }
      if (roleRef.current === "student") {
        void fetch(`/api/streams/${streamId}/leave`, {
          method: "POST",
        }).catch(() => {});
      }
      socket.disconnect();
    });

    /* — خروج خودکار (بستن تب/ترک صفحه) — */
    const handleUnload = () => {
      if (roleRef.current === "student" && !kickedRef.current) {
        try {
          navigator.sendBeacon(`/api/streams/${streamId}/leave`);
        } catch {
          /* noop */
        }
      }
    };
    window.addEventListener("pagehide", handleUnload);

    return () => {
      clearTimeout(joinTimer);
      socket.io.off("reconnect_attempt", reconnecting);
      incoming.current.clear();
      outgoing.current.clear();
      window.removeEventListener("pagehide", handleUnload);
      handleUnload();
      roomEpoch.current++;
      stopLocalMedia();
      earlyIceRef.current.clear();
      knownPublishersRef.current.clear();
      for (const timer of offerTimersRef.current.values()) clearTimeout(timer);
      offerTimersRef.current.clear();
      offerEpochs.current.clear(); viewerEpochs.current.clear();
      for (const [, entry] of viewersRef.current) {
        try {
          entry.session.close();
        } catch {
          /* بسته */
        }
      }
      viewersRef.current.clear();
      for (const [, sub] of subsRef.current) {
        try {
          clearInterval(sub.monitor); clearTimeout(sub.deadline);
          sub.session.close();
        } catch {
          /* بسته */
        }
      }
      subsRef.current.clear();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [
    streamId,
    subscribeTo,
    dropSubscription,
    handleRemoteOffer,
    rebuildViewer,
    stopLocalMedia,
    closeOutgoing,
    mediaFailure,
  ]);

  /* ———————————— انتشار رسانه (استاد/دانشجوی اجازه‌گرفته) ———————————— */

  /** اعلام شروع پخش به اتاق + دیتابیس (برای استاد/مدیر) */
  const announcePublishStart = useCallback(async () => {
    const socket = socketRef.current;
    if (!socket?.connected) throw new Error("ارتباط با کلاس برقرار نیست.");
    if (role === "host") {
      const response = await fetch(`/api/streams/${encodeURIComponent(streamId)}/host-status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "live" }),
      });
      if (!response.ok) throw new Error("شروع جلسه ثبت نشد. دوباره تلاش کنید.");
      socket.emit("host:live", { streamId });
      setRoomStatus("live");
      setHostOnline(true);
      setConnError(null);
    }
    socket.emit("publish", { streamId, active: true });
    publishingRef.current = true;
    setPublishing(true);
  }, [streamId, role]);

  /** شروع پخش (دوربین + میکروفون یا فقط میکروفون) */
  const startBroadcast = useCallback(
    async (mode: "av" | "audio") => {
      try {
        const gum = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: mode === "av" ? HOST_VIDEO_CONSTRAINTS : false,
        });
        localMediaRef.current.camStream = gum;
        setLocalStream(gum);
        setCamOff(gum.getVideoTracks().length === 0);
        await announcePublishStart().catch((error) => {
          stopLocalMedia();
          throw error;
        });
        await rebuildAllViewers();
      } catch (error) {
        if (error instanceof Error && error.name === "Error") throw error;
        throw new Error("دسترسی به دوربین یا میکروفون داده نشد.");
      }
    },
    [announcePublishStart, rebuildAllViewers, stopLocalMedia]
  );

  /** اشتراک/توقف صفحه‌ی دسکتاپ */
  const toggleScreenShare = useCallback(async () => {
    const socket = socketRef.current;
    if (!socket) return;
    const { camStream, screenStream } = localMediaRef.current;
    if (screenStream) {
      // — توقف اشتراک صفحه —
      for (const t of screenStream.getVideoTracks()) t.stop();
      localMediaRef.current.screenStream = null;
      setScreenSharing(false);
      if (!camStream) {
        socket.emit("publish", { streamId, active: false });
        publishingRef.current = false;
        setPublishing(false);
        return;
      }
      await rebuildAllViewers();
      return;
    }

    // — شروع اشتراک صفحه —
    try {
      const ss = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      localMediaRef.current.screenStream = ss;
      setScreenSharing(true);
      ss.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (localMediaRef.current.screenStream === ss) {
          localMediaRef.current.screenStream = null;
          setScreenSharing(false);
          if (!localMediaRef.current.camStream) {
            socketRef.current?.emit("publish", { streamId, active: false });
            publishingRef.current = false;
            setPublishing(false);
          } else {
            void rebuildAllViewers();
          }
        }
      });
      if (!publishing) {
        await announcePublishStart().catch((error) => {
          stopLocalMedia();
          throw error;
        });
      }
      await rebuildAllViewers();
    } catch {
      throw new Error("اشتراک صفحه لغو شد.");
    }
  }, [streamId, publishing, rebuildAllViewers, announcePublishStart, stopLocalMedia]);

  /** توقف کامل پخش خودم */
  const stopPublishing = useCallback(() => {
    stopLocalMedia();
    socketRef.current?.emit("publish", { streamId, active: false });
    publishingRef.current = false;
    setPublishing(false);
    closeOutgoing();
  }, [streamId, stopLocalMedia, closeOutgoing]);

  const toggleMic = useCallback(() => {
    const tracks = localMediaRef.current.camStream?.getAudioTracks() ?? [];
    if (tracks.length === 0) return;
    const next = !micMuted;
    for (const t of tracks) t.enabled = !next;
    setMicMuted(next);
  }, [micMuted]);

  const toggleCam = useCallback(async () => {
    if (role !== "host" || cameraPending.current || !publishingRef.current) return;
    const media = localMediaRef.current;
    const previous = media.camStream;
    const screen = media.screenStream;
    const camera = previous?.getVideoTracks()[0];
    const removeCamera = (track: MediaStreamTrack) => {
      const current = media.camStream;
      if (!current?.getVideoTracks().includes(track)) return;
      track.stop();
      const audio = current.getAudioTracks();
      media.camStream = audio.length ? new MediaStream(audio) : null;
      setLocalStream(media.camStream);
      setCamOff(true);
      if (!media.camStream && !media.screenStream) stopPublishing();
      else void rebuildAllViewers();
    };
    if (camera) {
      removeCamera(camera);
      return;
    }
    cameraPending.current = true;
    try {
      const video = await navigator.mediaDevices.getUserMedia({
        video: HOST_VIDEO_CONSTRAINTS, audio: false,
      });
      if (!publishingRef.current || previous !== media.camStream ||
          (!previous && screen !== media.screenStream)) {
        video.getTracks().forEach((track) => track.stop());
        return;
      }
      const track = video.getVideoTracks()[0];
      track.addEventListener("ended", () => removeCamera(track), { once: true });
      media.camStream = new MediaStream([...(previous?.getAudioTracks() ?? []), track]);
      setLocalStream(media.camStream);
      setMediaError(null);
      setCamOff(false);
      await rebuildAllViewers();
    } catch {
      setMediaError("دوربین روشن نشد. دسترسی دوربین مرورگر را بررسی کنید.");
    } finally {
      cameraPending.current = false;
    }
  }, [role, rebuildAllViewers, stopPublishing]);

  /* ———————————— اقدامات ———————————— */

  const sendChat = useCallback(
    (text: string, file?: ChatFile): Promise<string | null> => {
      const clean = text.trim().slice(0, 500);
      return new Promise((resolve) => {
        const socket = socketRef.current;
        if (!clean && !file) return resolve(null);
        if (!socket?.connected) {
          resolve("اتصال به کلاس برقرار نیست.");
          return;
        }
        // پاسخ سرور (ack): خطاها مثل «گفتگو قفل است» به کاربر می‌رسد
        socket
          .timeout(8000)
          .emit(
            "chat",
            { streamId, text: clean, file },
            (err: unknown, res: unknown) => {
              if (err) {
                resolve(null); // مهلت تمام شد — پیام ممکن است رسیده باشد
                return;
              }
              const r = res as { ok?: boolean; error?: string } | null;
              if (r && r.ok === false) {
                resolve(r.error ?? "ارسال پیام ممکن نشد.");
                return;
              }
              resolve(null);
            }
          );
      });
    },
    [streamId]
  );

  /** قفل/بازکردن گفتگو برای دانشجوها — فقط میزبان؛ نتیجه با رویداد chat:locked برمی‌گردد */
  const toggleChatLock = useCallback(() => {
    const socket = socketRef.current;
    if (!socket?.connected) return;
    socket.emit("chat:lock", {
      streamId,
      locked: !chatLockedRef.current,
    });
  }, [streamId]);

  /** بارگذاری فایل پیوست چت کلاس — میزبان (مدیر یا استاد مالک جلسه)؛
   *  فایل در گالری مدیر (بخش «چت کلاس آنلاین») هم ثبت می‌شود.
   *  آپلود با XHR مشترک سایت تا درصد پیشرفت به فراخواننده گزارش شود */
  const uploadChatFile = useCallback(
    (
      file: File,
      onProgress?: (percent: number) => void,
    ): Promise<ChatFile | string> => {
      return (async () => {
        try {
          const form = new FormData();
          form.append("file", file);
          const data = await uploadWithProgress<{
            url?: string;
            name?: string;
            size?: number;
            mime?: string;
            error?: string;
          }>(
            `/api/streams/${encodeURIComponent(streamId)}/chat-file`,
            form,
            onProgress
              ? { onProgress: (p) => onProgress(p.percent) }
              : undefined,
          );
          if (!data?.url) {
            return (
              data?.error ?? "بارگذاری فایل ناموفق بود — دوباره تلاش کنید."
            );
          }
          return {
            name: data.name ?? file.name,
            url: data.url,
            size: data.size ?? file.size,
            mime: data.mime ?? file.type,
          } satisfies ChatFile;
        } catch (err) {
          // uploadWithProgress پیام error سرور را در Exception می‌گذارد؛
          // فقط خطاهای بی‌پیام به متن عمومی می‌رسند
          return err instanceof Error && err.message
            ? err.message
            : "بارگذاری فایل ناموفق بود — اتصال اینترنت را بررسی کنید.";
        }
      })();
    },
    [streamId]
  );

  /** تغییر کیفیت دریافت — اشتراک‌ها با کیفیت نو دوباره ساخته می‌شوند */
  const setQuality = useCallback((mode: QualityMode) => {
    if (qualityRef.current === mode) return;
    qualityRef.current = mode;
    setQualityState(mode);
    const socket = socketRef.current;
    if (!socket?.connected) return;
    // Keep receiving audio while the publisher adjusts bitrate or negotiates a new offer.
    for (const [publisherId] of knownPublishersRef.current) {
      socket.emit("subscribe-request", { streamId, publisherId, quality: mode });
    }
  }, [streamId]);

  const requestMedia = useCallback(
    (_kind: MediaRequestKind) => {
      // دانشجو فقط «صدا» درخواست می‌کند (آیکون دست) — تصویر او هرگز به
      // استریم راه ندارد؛ سرور هم هر kind دیگری را "audio" تفسیر می‌کند
      setRequestedKind("audio");
      setRequestPending(true);
      socketRef.current?.emit("media:request", { streamId, kind: "audio" });
    },
    [streamId]
  );

  const respondMedia = useCallback(
    (userId: string, grant: boolean) => {
      socketRef.current?.emit("media:response", { streamId, userId, grant });
      setMediaRequests((prev) => prev.filter((r) => r.userId !== userId));
      // به‌روزرسانی خوش‌بینانه‌ی نشان اجازه در فهرست حاضران (رویداد
      // user-grant-changed سرور هم می‌رسد و همان را تایید می‌کند)
      setUsers((prev) =>
        prev.map((u) =>
          u.userId === userId ? { ...u, granted: grant } : u
        )
      );
    },
    [streamId]
  );

  const revokeMedia = useCallback(
    (userId: string) => {
      socketRef.current?.emit("media:revoke", { streamId, userId });
      // به‌روزرسانی خوش‌بینانه — رویداد سرور هم می‌رسد
      setUsers((prev) =>
        prev.map((u) =>
          u.userId === userId ? { ...u, granted: false } : u
        )
      );
    },
    [streamId]
  );

  /** پایان داوطلبانه‌ی صحبت — دانشجو خودش اشتراک صدا را قطع می‌کند:
   *  پخش می‌بندد، اجازه را آزاد می‌کند و آیکون «دست» برمی‌گردد */
  const releaseMedia = useCallback(() => {
    stopLocalMedia();
    closeOutgoing();
    socketRef.current?.emit("publish", { streamId, active: false });
    publishingRef.current = false;
    setPublishing(false);
    setGranted(false);
    // سرور اجازه را آزاد و media:revoked را برمی‌گرداند (خنثی — همه بسته شده‌اند)
    socketRef.current?.emit("media:release", { streamId });
  }, [streamId, stopLocalMedia, closeOutgoing]);

  const kickUser = useCallback(
    async (userId: string) => {
      // سند ماندگار در دیتابیس + اخراج لحظه‌ای از سرویس
      try {
        await fetch(`/api/admin/streams/${streamId}/kick`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId }),
        });
      } catch {
        /* سرویس خودش اخراج را انجام می‌دهد */
      }
      socketRef.current?.emit("kick", { streamId, userId });
    },
    [streamId]
  );

  const endStream = useCallback(async () => {
    stopPublishing();
    socketRef.current?.emit("host:ended", { streamId });
    setRoomStatus("ended");
    // پایان جلسه برای هر دو نقش میزبان (مدیر/استاد) — با بسته‌شدن جلسه،
    // باکس «دعوت به کلاس» هم بلافاصله از پنل کاربران حذف می‌شود
    try {
      await fetch(`/api/streams/${streamId}/host-status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ended" }),
      });
    } catch {
      /* بهترین تلاش */
    }
  }, [streamId, stopPublishing]);

  const leaveRoom = useCallback(() => {
    if (roleRef.current === "student" && !kickedRef.current) {
      void fetch(`/api/streams/${streamId}/leave`, {
        method: "POST",
      }).catch(() => {});
    }
    socketRef.current?.emit("leave", { streamId });
    socketRef.current?.disconnect();
  }, [streamId]);

  // Refresh credentials for new negotiations without tearing down healthy peers.
  useEffect(() => {
    const timer = setInterval(() => {
      const config = rtcConfigRef.current;
      if (socketRef.current?.connected && config?.turnConfigured && config.expiresAt <= Date.now() + 120_000)
        void ensureRtcConfig().catch(error => mediaFailure("refresh-ice", error));
    }, 30_000);
    return () => clearInterval(timer);
  }, [ensureRtcConfig, mediaFailure]);

  return useMemo(
    () => ({
      connStatus,
      connError,
      me,
      roomStatus,
      hostOnline,
      users,
      chat,
      kicked,
      granted,
      requestedKind,
      requestPending,
      mediaRequests,
      remotePublishers,
      publishing,
      mediaError,
      screenSharing,
      micMuted,
      camOff,
      localStream,
      quality,
      setQuality,
      chatLocked,
      liveHostMsgTs,
      sendChat,
      toggleChatLock,
      uploadChatFile,
      requestMedia,
      respondMedia,
      revokeMedia,
      releaseMedia,
      kickUser,
      startBroadcast,
      toggleScreenShare,
      toggleMic,
      toggleCam,
      stopPublishing,
      endStream,
      leaveRoom,
    }),
    [
      connStatus,
      connError,
      me,
      roomStatus,
      hostOnline,
      users,
      chat,
      kicked,
      granted,
      requestedKind,
      requestPending,
      mediaRequests,
      remotePublishers,
      publishing,
      mediaError,
      screenSharing,
      micMuted,
      camOff,
      localStream,
      quality,
      setQuality,
      chatLocked,
      liveHostMsgTs,
      sendChat,
      toggleChatLock,
      uploadChatFile,
      requestMedia,
      respondMedia,
      revokeMedia,
      releaseMedia,
      kickUser,
      startBroadcast,
      toggleScreenShare,
      toggleMic,
      toggleCam,
      stopPublishing,
      endStream,
      leaveRoom,
    ]
  );
}
