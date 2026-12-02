# Data, assets and deployment boundaries

No live databases, accounts, conversations, RAG documents/vector-store data,
private images, signing material, production .env or video library is imported.
The existing installations retain these unchanged. Source recovery and data
recovery are separate operations.

| Kind | New location/policy |
| --- | --- |
| Client/backend source and essential art | Versioned mobile/,backend/,packages/ |
| Build output/native staging | Ignored .build/ |
| Installed toolchains and migration reports | Ignored .local/ |
| New backend databases/private uploads | Ignored var/backend/ |
| Video metadata/posters/catalog | Ignored var/cache/video-library/ |
| Source videos/compatible video copies | External directories supplied explicitly |
| Signing keys/provider credentials | External secret store or untracked environment |
| Old recovery bundles/APKs/evidence | Retained in the original workspace; not duplicated |

The video service defaults to a new18186port through tools/run-video.py, with
media preparation OFF. It does not rewrite source videos or existing caches.
Specify --root and --playback-cache. A generated catalog is stored in runtime
cache; the tracked client catalog remains the read-only fallback.

Existing production public asset URLs and immutable image hashes are retained.
Client source contains every bundled art dependency; the backend contains the
images served by the garden art endpoint. A new deployment must publish the
corresponding source assets and configure API/asset/video/update routing before
traffic switches. No service registration, remote upload, DNS or routing change
is performed by this migration.

Android updates and video service code are intentionally separate services even
though the source is in one Git repository. Configure different ports/hosts and
persistent external data directories during deployment.

The update service defaults to loopback18187 with var/updates/uploads and
var/updates/public,overridable by WELLNESS_APK_UPLOADS/WELLNESS_APK_PUBLIC.
This removes the old server-account-specific path from the new service.
