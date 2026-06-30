'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import {
  Camera,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  VideoOff,
  X,
} from 'lucide-react';
import {
  averageDescriptors,
  checkEnrollmentQuality,
  computeDescriptor,
  countFaces,
  ENROLLMENT_QUALITY_THRESHOLD,
  FACE_DESCRIPTOR_LENGTH,
  loadFaceModels,
  MODEL_VERSION,
  modelsReady,
} from '@/lib/face-api';
import { newId, saveUser, type EnrolledUser } from '@/lib/storage';

/** Number of descriptors we average to form the reference. */
const ENROLLMENT_FRAME_COUNT = 3;

type Step = 'name' | 'capture' | 'submitting' | 'done';

export function FaceEnrollmentWizard({
  open,
  onClose,
  onEnrolled,
}: {
  open: boolean;
  onClose: () => void;
  onEnrolled?: (user: EnrolledUser) => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || typeof document === 'undefined' || !open) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="face-enrollment-title"
      className="fixed inset-0 z-[2000] flex items-center justify-center p-4"
    >
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
      />
      <div className="relative w-full max-w-md rounded-2xl bg-white p-5 text-[var(--text)] shadow-xl ring-1 ring-black/5">
        <Body onClose={onClose} onEnrolled={onEnrolled} />
      </div>
    </div>,
    document.body,
  );
}

function Body({
  onClose,
  onEnrolled,
}: {
  onClose: () => void;
  onEnrolled?: (user: EnrolledUser) => void;
}) {
  const [step, setStep] = useState<Step>('name');
  const [name, setName] = useState('');
  const [descriptors, setDescriptors] = useState<number[][]>([]);
  const [error, setError] = useState<string | null>(null);
  const [savedUser, setSavedUser] = useState<EnrolledUser | null>(null);

  function handleNameContinue() {
    if (name.trim().length < 2) {
      setError('Please enter a name with at least 2 characters.');
      return;
    }
    setError(null);
    setStep('capture');
  }

  function handleSubmit(finalDescriptors: number[][]) {
    setStep('submitting');
    setError(null);
    try {
      const averaged = averageDescriptors(finalDescriptors);
      if (averaged.length !== FACE_DESCRIPTOR_LENGTH) {
        throw new Error(
          `Unexpected descriptor length (${averaged.length}); please retry.`,
        );
      }
      const user: EnrolledUser = {
        id: newId(),
        name: name.trim(),
        embedding: averaged,
        modelVersion: MODEL_VERSION,
        enrolledAt: new Date().toISOString(),
      };
      saveUser(user);
      setSavedUser(user);
      setStep('done');
      toast.success('Enrollment saved', {
        description: `${user.name} can now clock in with face recognition.`,
      });
      onEnrolled?.(user);
    } catch (err) {
      setStep('capture');
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save your reference. Please try again.',
      );
    }
  }

  return (
    <>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2
            id="face-enrollment-title"
            className="flex items-center gap-1.5 text-lg font-semibold"
          >
            <ShieldCheck
              className="h-5 w-5 text-[var(--accent)]"
              aria-hidden
            />
            Enroll a new face
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            One-time setup. The face fingerprint stays on this device
            (browser localStorage).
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

      {error ? (
        <div
          role="alert"
          className="mb-3 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700"
        >
          {error}
        </div>
      ) : null}

      {step === 'name' ? (
        <NameStep
          name={name}
          setName={setName}
          onContinue={handleNameContinue}
          onCancel={onClose}
        />
      ) : null}

      {step === 'capture' ? (
        <CaptureStep
          descriptors={descriptors}
          setDescriptors={setDescriptors}
          onDone={handleSubmit}
          onCancel={onClose}
        />
      ) : null}

      {step === 'submitting' ? (
        <div className="flex flex-col items-center gap-2 py-6 text-sm text-[var(--text-muted)]">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
          <span>Saving the reference…</span>
        </div>
      ) : null}

      {step === 'done' ? (
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <CheckCircle2 className="h-10 w-10 text-green-600" aria-hidden />
          <div className="text-sm font-medium">
            {savedUser ? `${savedUser.name} is enrolled` : "You're enrolled"}
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            Next time you clock in, the matcher will identify the user
            from their face automatically.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="mt-2 rounded-md bg-[var(--ink)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
          >
            Done
          </button>
        </div>
      ) : null}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Step 1 — Name                                                               */
/* -------------------------------------------------------------------------- */

function NameStep({
  name,
  setName,
  onContinue,
  onCancel,
}: {
  name: string;
  setName: (v: string) => void;
  onContinue: () => void;
  onCancel: () => void;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium" htmlFor="enroll-name">
        Name
      </label>
      <input
        id="enroll-name"
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoFocus
        placeholder="e.g. Juan Dela Cruz"
        className="mb-4 w-full rounded-md border border-[var(--border)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/30"
      />
      <p className="mb-4 rounded-md border border-[var(--border)] bg-[var(--surface-hover)] p-3 text-[11px] leading-relaxed text-[var(--text-muted)]">
        We will capture {ENROLLMENT_FRAME_COUNT} frames and average them
        into a 128-number descriptor. No raw photos leave this device —
        only the descriptor is stored.
      </p>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-3 py-2 text-sm text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onContinue}
          disabled={name.trim().length < 2}
          className="rounded-md bg-[var(--ink)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          Continue
        </button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Step 2 — Three-frame capture                                                */
/* -------------------------------------------------------------------------- */

function CaptureStep({
  descriptors,
  setDescriptors,
  onDone,
  onCancel,
}: {
  descriptors: number[][];
  setDescriptors: (v: number[][]) => void;
  onDone: (final: number[][]) => void;
  onCancel: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [modelsLoaded, setModelsLoaded] = useState(modelsReady());

  useEffect(() => {
    let cancelled = false;
    void loadFaceModels()
      .then(() => {
        if (!cancelled) setModelsLoaded(true);
      })
      .catch(() => {
        if (!cancelled) {
          setError(
            'Could not load the face recognition models. Make sure the model weights are present under /public/face-models, then reload.',
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) track.stop();
        streamRef.current = null;
      }
    };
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
          /* autoplay block — playsInline + muted should cover it */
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

  async function captureFrame() {
    if (!videoRef.current || !modelsLoaded) return;
    setBusy(true);
    setError(null);
    try {
      const faceCount = await countFaces(videoRef.current);
      if (faceCount === 0) {
        setError(
          'No face detected. Centre your face in the frame and try again.',
        );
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
      const next = [...descriptors, descriptor];
      setDescriptors(next);
      if (next.length === ENROLLMENT_FRAME_COUNT) {
        const quality = checkEnrollmentQuality(next);
        if (!quality.ok) {
          setDescriptors([]);
          setError(
            `Captures did not agree (drift ${quality.maxPairwiseDistance.toFixed(
              2,
            )} > ${ENROLLMENT_QUALITY_THRESHOLD}). Keep your head still and retry.`,
          );
          return;
        }
        onDone(next);
      }
    } catch {
      setError('Capture failed — please try again.');
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setDescriptors([]);
    setError(null);
  }

  const remaining = ENROLLMENT_FRAME_COUNT - descriptors.length;

  return (
    <div>
      <div className="mb-2 text-[11px] text-[var(--text-muted)]">
        We&apos;ll take {ENROLLMENT_FRAME_COUNT} frames so the matcher
        has a stable reference. Keep your face centred and your
        expression neutral.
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
              {error ? 'Camera unavailable' : 'Camera is off'}
            </span>
          </div>
        ) : null}
        <div className="absolute right-2 top-2 flex gap-1">
          {Array.from({ length: ENROLLMENT_FRAME_COUNT }).map((_, i) => (
            <span
              key={i}
              aria-label={i < descriptors.length ? 'Captured' : 'Pending'}
              className={
                i < descriptors.length
                  ? 'h-2 w-2 rounded-full bg-green-400'
                  : 'h-2 w-2 rounded-full bg-white/40'
              }
            />
          ))}
        </div>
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
          className="mb-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700"
        >
          {error}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-3 py-2 text-sm text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
        >
          Cancel
        </button>
        {descriptors.length > 0 ? (
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center rounded-md px-2.5 py-1.5 text-xs text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden />
            Restart captures
          </button>
        ) : null}
        {streaming ? (
          <button
            type="button"
            onClick={captureFrame}
            disabled={busy || !modelsLoaded || remaining <= 0}
            className="inline-flex items-center rounded-md bg-[var(--ink)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
          >
            {busy ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Capturing…
              </>
            ) : (
              <>
                <Camera className="mr-2 h-4 w-4" aria-hidden />
                Capture ({remaining} left)
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={startCamera}
            disabled={starting || !modelsLoaded}
            className="inline-flex items-center rounded-md bg-[var(--ink)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
          >
            {starting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Starting camera…
              </>
            ) : (
              <>
                <Camera className="mr-2 h-4 w-4" aria-hidden />
                Start camera
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
