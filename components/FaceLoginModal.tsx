'use client';

/**
 * Face login modal — opens the camera, computes a 128-D descriptor,
 * and identifies the closest enrolled user with L2 distance ≤
 * `DEFAULT_MATCH_THRESHOLD`. Resolves the parent with the matched
 * user so the page can start a session. There is no per-punch
 * re-verification once logged in — punches record directly under the
 * session user until they tap Logout.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Loader2,
  LogIn,
  ShieldAlert,
  VideoOff,
  X,
} from 'lucide-react';
import {
  computeDescriptor,
  countFaces,
  DEFAULT_MATCH_THRESHOLD,
  findBestMatch,
  loadFaceModels,
  modelsReady,
} from '@/lib/face-api';
import type { EnrolledUser } from '@/lib/storage';

export interface LoginResult {
  user: EnrolledUser;
  distance: number;
}

export interface FaceLoginModalProps {
  open: boolean;
  users: EnrolledUser[];
  onClose: () => void;
  onLogin: (result: LoginResult) => void;
  /**
   * When set, the scan only succeeds if the best match is THIS user.
   * Use for "verify the currently signed-in user" flows
   * (e.g. confirming the Clock Out punch).
   */
  requireUserId?: string;
  /** Override the dialog heading (defaults to "Sign in with face"). */
  title?: string;
  /** Override the descriptive subtitle under the heading. */
  description?: string;
  /** Override the primary button label (defaults to "Scan and sign in"). */
  submitLabel?: string;
  /** Override the busy/spinner label (defaults to "Matching face…"). */
  busyLabel?: string;
}

export function FaceLoginModal(props: FaceLoginModalProps) {
  const { open, onClose } = props;
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || typeof document === 'undefined' || !open) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="face-login-title"
      className="fixed inset-0 z-[2000] flex items-center justify-center p-4"
    >
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
      />
      <div className="relative w-full max-w-md rounded-2xl bg-white p-5 text-[var(--text)] shadow-xl ring-1 ring-black/5">
        <Body {...props} />
      </div>
    </div>,
    document.body,
  );
}

function Body({
  users,
  onClose,
  onLogin,
  requireUserId,
  title,
  description,
  submitLabel,
  busyLabel,
}: FaceLoginModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [starting, setStarting] = useState(false);
  const [modelsLoaded, setModelsLoaded] = useState(modelsReady());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadFaceModels()
      .then(() => {
        if (!cancelled) setModelsLoaded(true);
      })
      .catch(() => {
        if (!cancelled) {
          setError(
            'Could not load the face recognition models. Make sure the model weights are present under /public/face-models.',
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-start the camera as soon as the modal opens.
  useEffect(() => {
    void startCamera();
    return () => {
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) track.stop();
        streamRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function startCamera() {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
      setError('Camera is not supported by this browser.');
      return;
    }
    setStarting(true);
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user',
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {
          /* autoplay handled by playsInline + muted */
        });
      }
      setStreaming(true);
    } catch (err) {
      const name = (err as DOMException)?.name ?? '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setError(
          'Camera access was blocked. Allow camera access from the address bar and retry.',
        );
      } else if (name === 'NotFoundError') {
        setError('No webcam detected.');
      } else if (name === 'NotReadableError') {
        setError(
          'The camera is in use by another app (Teams, Zoom, etc.). Close it and retry.',
        );
      } else {
        setError('Could not start the camera. Please retry.');
      }
    } finally {
      setStarting(false);
    }
  }

  async function login() {
    if (!videoRef.current || !modelsLoaded) return;
    if (users.length === 0) {
      setError('No users are enrolled yet. Enroll a face first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const faceCount = await countFaces(videoRef.current);
      if (faceCount === 0) {
        setError('No face detected. Centre your face in the frame.');
        return;
      }
      if (faceCount > 1) {
        setError(
          `${faceCount} faces detected — only one person should be in frame.`,
        );
        return;
      }
      const descriptor = await computeDescriptor(videoRef.current);
      if (!descriptor) {
        setError('Could not extract a clear face fingerprint. Try again.');
        return;
      }
      // In verify mode, only score against the required user so a
      // visually similar enrolled user can never satisfy the check.
      const pool = requireUserId
        ? users.filter((u) => u.id === requireUserId)
        : users;
      const match = findBestMatch(descriptor, pool, DEFAULT_MATCH_THRESHOLD);
      if (!match) {
        setError(
          requireUserId
            ? `Face didn't match the signed-in user (L2 > ${DEFAULT_MATCH_THRESHOLD.toFixed(2)}). Centre your face under good lighting and retry.`
            : `No enrolled user matched (closest distance > ${DEFAULT_MATCH_THRESHOLD.toFixed(
                2,
              )}). Enroll first, or try again under better lighting.`,
        );
        return;
      }
      const user = users.find((u) => u.id === match.userId);
      if (!user) {
        setError('Matched user disappeared from storage. Please reload.');
        return;
      }
      onLogin({ user, distance: match.distance });
    } catch {
      setError('Login failed — please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2
            id="face-login-title"
            className="flex items-center gap-1.5 text-lg font-semibold"
          >
            <LogIn className="h-5 w-5 text-[var(--accent)]" aria-hidden />
            {title ?? 'Sign in with face'}
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            {description ??
              `We'll match your face against the ${users.length} ${
                users.length === 1 ? 'enrolled user' : 'enrolled users'
              } on this device. Match threshold: L2 ≤ ${DEFAULT_MATCH_THRESHOLD.toFixed(2)}.`}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="relative mb-2 aspect-[4/3] w-full overflow-hidden rounded-md bg-black/80 ring-1 ring-black/10">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          aria-label="Live camera preview"
          className={
            streaming
              ? 'h-full w-full object-cover'
              : 'h-full w-full object-cover opacity-0'
          }
        />
        {!streaming ? (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/80">
            <VideoOff className="h-6 w-6" aria-hidden />
            <span className="text-[11px] font-medium">
              {starting
                ? 'Starting camera…'
                : error
                  ? 'Camera unavailable'
                  : 'Camera is off'}
            </span>
          </div>
        ) : null}
      </div>

      {!modelsLoaded ? (
        <div className="mb-2 flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
          <Loader2 className="h-3 w-3 animate-spin" />
          Loading face recognition models (~6 MB, first time only)…
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="mb-2 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700"
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded-md px-3 py-2 text-sm text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={login}
          disabled={!streaming || !modelsLoaded || busy || users.length === 0}
          className="inline-flex items-center rounded-md bg-[var(--ink)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          {busy ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {busyLabel ?? 'Matching face…'}
            </>
          ) : (
            <>
              <Camera className="mr-2 h-4 w-4" aria-hidden />
              {submitLabel ?? 'Scan and sign in'}
            </>
          )}
        </button>
      </div>

      {users.length === 0 ? (
        <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
          You need to enroll at least one face before you can sign in.
          Close this dialog and open <em>Manage users</em>.
        </p>
      ) : null}
    </>
  );
}
