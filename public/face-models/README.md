# Face Recognition Models

This directory hosts the pre-trained model weights consumed by
[`face-api.js`](https://github.com/justadudewhohacks/face-api.js) on
the client. The app loads them from `/face-models/*` whenever the
enrollment wizard or the verification modal opens.

## Required files

Download these from the upstream `face-api.js` model repo
(<https://github.com/justadudewhohacks/face-api.js/tree/master/weights>)
and drop them into this folder:

```
face-models/
├── tiny_face_detector_model-weights_manifest.json
├── tiny_face_detector_model-shard1
├── face_landmark_68_tiny_model-weights_manifest.json
├── face_landmark_68_tiny_model-shard1
├── face_recognition_model-weights_manifest.json
├── face_recognition_model-shard1
└── face_recognition_model-shard2
```

Total payload: ~6.5 MB. After the first load they come from the HTTP
cache.

## Models used

| Model                       | Purpose                                  | Size    |
| --------------------------- | ---------------------------------------- | ------- |
| `tinyFaceDetector`          | Locate a single face in the frame        | ~190 KB |
| `faceLandmark68TinyNet`     | 68-point landmarks (alignment input)     | ~80 KB  |
| `faceRecognitionNet`        | Encode the face to a 128-D L2 descriptor | ~6.2 MB |

## Quick download (PowerShell)

```powershell
$base = 'https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights'
$out  = 'public/face-models'
$files = @(
  'tiny_face_detector_model-weights_manifest.json',
  'tiny_face_detector_model-shard1',
  'face_landmark_68_tiny_model-weights_manifest.json',
  'face_landmark_68_tiny_model-shard1',
  'face_recognition_model-weights_manifest.json',
  'face_recognition_model-shard1',
  'face_recognition_model-shard2'
)
foreach ($f in $files) {
  Invoke-WebRequest -Uri "$base/$f" -OutFile (Join-Path $out $f)
}
```

## Model version pinning

The descriptor model version is hard-coded as
`face-api.js@0.22.2/face_recognition_v1` in
[`lib/face-api.ts`](../../lib/face-api.ts) and is stored alongside
every enrolled reference. If you swap the model file you MUST bump
that constant — existing enrollments captured against the old model
will silently produce bad matches against the new one.
