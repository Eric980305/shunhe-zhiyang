# Public mobile backend

The production route is `https://health.linkwise.site/api/v1` → Alibaba Caddy →
cloud loopback `127.0.0.1:18085` → reverse SSH → local API `127.0.0.1:18085`.
The API uses local Qdrant at port 6333 and the existing private provider settings.
Model credentials, documents and vectors stay on the backend side.

## Start, stop and inspect

Run these commands from the Wellness backend directory, in a logged-in macOS
shell. Start Docker/OrbStack and ensure the existing Qdrant container is running:

```bash
docker start doctor_expert_platform-qdrant-1
docker start deepresearch-translation-translator-1
uv run python scripts/public-service.py start \
  --ssh-target ecs-user@8.148.226.254 \
  --identity-file /Users/eric/Desktop/Server/pair_key.pem
uv run python scripts/public-service.py status
```

To stop public access and the local API, including their next-login startup:

```bash
uv run python scripts/public-service.py stop
```

`start` now prints authentication/setup progress and each readiness result.
After job installation, the readiness stage has a thirty-second wall-clock
deadline; each local/public probe is capped at three seconds, including DNS,
TLS and body reads. These probes use system curl directly, retain certificate
verification and do not follow redirects or depend on desktop proxy settings.
Success returns the existing JSON result. Public failure reports separate
local/public readiness and recognizes newly logged SSH forwarding,
authentication, host-verification and connection errors without printing raw
logs. The authentication commands and launchctl calls also have bounded waits.
Draining a previous unmanaged API remains a separately announced sixty-second
stage. Repeating start with a different shell PATH does not replace healthy jobs;
changing the SSH target or agent socket still requires the documented stop/start.

If readiness times out or is interrupted with Ctrl+C, installed launchd jobs
remain supervised. Inspect `status`; use `stop` to stop the actual services.
Do not additionally run Uvicorn on 18085 while the managed API is running.

The translator reuses deepresearch's installed LibreTranslate container and model
volume at loopback port 5014. It translates saved questions/answers and batches
the latest 20 history titles in Chinese/English without rewriting originals;
Qdrant is unrelated to translation. If this existing container is absent, use the
reference project's `compose.translation.yml` to create it. The service must be
running for language switching of history; original text and retry remain available
when it is stopped. One translation runs at a time, with four unfinished jobs
maximum and a 180-second deadline. This is separate from the eight answer threads.
The bilingual adapter keeps target-language fragments unchanged and sends an
explicit source language for the remainder; automatic list detection otherwise
mislabels mixed-language histories. Machine translations remain selectable beside
originals and can be imperfect, particularly for specialist terminology.

The script manages only `site.linkwise.wellness-backend` and
`site.linkwise.wellness-tunnel` in `~/Library/LaunchAgents`. It preserves Qdrant,
the shared translation container, cloud Caddy configuration, and unrelated SSH
sessions/services. `start` is
idempotent for the same configuration; stop before changing its configuration.
The old unmanaged Wellness listener is drained before supervision is installed.

One Uvicorn process serves the API; the existing dedicated answer pool still has
eight threads. These are separate concurrency settings. Launchd restarts failed
processes. SSH verifies the existing known host, requires successful forwarding,
and checks connection liveness. The remote forward binds **only loopback**;
there is no public port 18085 or Qdrant ingress. Shutdown allows up to ten minutes
for in-flight model calls; unfinished work is never replayed automatically.

Logs are private files under `~/Library/Logs/Wellness`. Launchd runs from the home
directory because macOS denies protected Documents working directories to this
daemon. It authenticates through the existing login SSH agent and a public-only
identity under `~/Library/Application Support/Wellness/ssh-identity.pub`. The
operator command loads the existing identity into the agent; no private key is
copied to the project or LaunchAgent. The private provider configuration is not
embedded in a plist.

After logout/reboot, start Docker/Qdrant and run `stop`, then `start` from the new
login shell to refresh agent authentication/socket configuration. Automatic SSH
reconnect works within that login session; unattended authentication across
reboots has not been configured. The Mac must remain awake with working network
access. Stopping/sleeping the Mac makes the mobile API temporarily unavailable.

The existing cloud block remains:

```caddy
health.linkwise.site {
    import zerossl_tls
    reverse_proxy 127.0.0.1:18085
}
```

## Scheduled check and recovery

The owner requested terminal-controlled scheduling. One native macOS LaunchAgent
now invokes the backend recovery script at 09:00, 14:30 and 18:30 system local time
(currently Asia/Shanghai), independently of Codex. The previous Codex heartbeat
automations `wellness-09-00`, `wellness-14-30`, `wellness-18-30` are paused to avoid
duplicate checks. From this backend directory:

```bash
# Enable daily checks and prevent idle system sleep, including on battery.
uv run python scripts/service-monitor.py start

# Inspect the schedule and its separate prevent_idle_sleep registration.
uv run python scripts/service-monitor.py status

# Perform a check and recovery immediately, without changing the schedule.
uv run python scripts/service-monitor.py check

# Disable checks and release their idle-sleep assertion, including next login.
uv run python scripts/service-monitor.py stop
```

These commands default to the existing `ecs-user@8.148.226.254` host and
`~/Desktop/Server/pair_key.pem` path; override with `--ssh-target` and
`--identity-file` when installing/checking another operator configuration. The
LaunchAgent is `~/Library/LaunchAgents/site.linkwise.wellness-check.plist`;
it uses three calendar entries rather than continuous process restarts.
Scheduler output is `~/Library/Logs/Wellness/check-schedule.log`. Close the
terminal/Codex after enabling; the schedule remains registered until stopped.

Since 2026-10-15, enabling the monitor also installs the owned
`~/Library/LaunchAgents/site.linkwise.wellness-awake.plist`. It runs the built-in
`/usr/bin/caffeinate -i`, supervised by launchd. This prevents idle system sleep
on battery and AC while still allowing Hot Corners/display sleep and screen
locking. The `-s` option is deliberately absent because it applies only on AC;
`-d` and `-u` are absent so the screen is not kept lit or woken. No administrator
permission, global energy-preference change, protected-file access or third-party
dependency is involved. Repeating `start` adds the assertion to an existing timer
without duplicating or replacing it. `status` includes `prevent_idle_sleep`.

`stop` removes both the calendar and this owned keep-awake job; API, SSH and
shared containers are left running, and existing power preferences apply again.
Other applications' sleep assertions are preserved. `check` remains one-shot and
does not enable keep-awake. Keep the lid open, remain logged in and maintain
network access. Battery-powered service consumes power continuously; this does
not override explicit Sleep, normal lid-close sleep, critical battery shutdown,
logout or power loss. It does not schedule hardware wake events. If the Mac
does sleep, StartCalendarInterval checks run after waking, not at the missed
wall-clock time. See the local `man caffeinate` and
[Apple timed-job sleep behavior](https://developer.apple.com/library/archive/documentation/MacOSX/Conceptual/BPSystemStartup/Chapters/ScheduledJobs.html).

Battery verification on 2026-10-15 confirms the native caffeinate idle-sleep
assertion. Repeating start keeps its PID; monitor stop/restart releases/restores
the assertion and timer with API/tunnel PIDs preserved. A native background check
exits zero with local/public health true. 182 offline tests pass, one paid test is
skipped; Ruff, compilation and diff checks pass. This verifies installation and
native execution, not a future scheduled time or an induced physical sleep test.

On 2026-10-14 the schedule was corrected for macOS file consent. It runs a
versioned, code-only snapshot under
`~/Library/Application Support/Wellness/operations/<revision>/` with the resolved
base Python outside Documents/Desktop/Downloads. The job receives the backend
root as nonsecret configuration; source code, data and provider configuration
retain their original locations. Its SSH identity is the public-only file and
authentication uses the login agent. Calendar recovery never falls back to a
Desktop private key, including when service registration files are missing.
If the login agent loses its identity, recovery reports a failure instead of
opening an unattended permission/password dialog.

Running `start` upgrades a recognized old schedule and checks the actual
background backend Python through a temporary launchd job before enabling the
new timer. This check imports the existing app without listening on a port,
recovering saved turns or calling AI providers. If macOS still denies the
backend's Documents access, the timer stays disabled and startup explains the
required one-time authorization while the operator is present. Code cannot
grant or bypass this OS consent; no broad Full Disk Access permission is added.
After authorizing, repeat `start`. `preflight.log` contains only an import marker
or error category. Repeat start preserves an identical active schedule and
ensures its keep-awake job exists. No credentials or user data are copied.

[Apple file access consent](https://support.apple.com/guide/security/controlling-app-access-to-files-secddd1d86a6/web)
documents why a background process cannot reuse Terminal's file permissions
implicitly. A new Python installation or revoked OS authorization requires a
fresh startup verification.

To deliberately stop public service and prevent later scheduled recovery:

```bash
uv run python scripts/service-monitor.py stop
uv run python scripts/public-service.py stop
```

Qdrant and translation remain running because they are shared. Use the earlier
service shutdown first, then stop shared dependencies only when their other
consumers may also stop:

```bash
docker stop deepresearch-translation-translator-1 doctor_expert_platform-qdrant-1
```

To invoke the low-level check directly with explicit settings:

```bash
uv run python scripts/check-recover.py \
  --ssh-target ecs-user@8.148.226.254 \
  --identity-file /Users/eric/Desktop/Server/pair_key.pem
```

The script checks Qdrant readiness, translator language availability and the
local/public Wellness health routes. Healthy services are untouched. It can open
the installed Docker runtime, start stopped existing containers, restore managed
launchd jobs and gracefully signal an unhealthy managed API or SSH connection.
It does not force-restart shared running containers, force-kill answer pipelines,
recreate containers, modify cloud Caddy, read consultation records or call paid
providers. A file lock prevents overlapping checks. Final health is rechecked for
up to three minutes after recovery; failed health exits nonzero. Safe timestamped
JSON results are appended to `~/Library/Logs/Wellness/check-recover.log`.

These checks supplement process supervision and are not continuous or external
outage monitoring. The Mac must be awake and logged in; machine/network outages
and lost SSH authentication can prevent recovery. Fresh-login authentication may
still require the documented operator stop/start. Stop the monitor before an
intentional extended shutdown, otherwise the next check attempts recovery.
Replacing Codex scheduling also removes its failed-run notification mechanism:
native runs record results/exit status locally and do not send external alerts.

Verification on 2026-10-14: the new native schedule exits zero with all four
health flags true. The backend import preflight passes through launchd. A
controlled recovery removed only the tunnel registration/job, then invoked the
native scheduled job: it ran the installed snapshot's start command with the
public identity, rebuilt the tunnel and restored public health. The API PID was
preserved; no new Python privacy prompt appeared in system logs. The timer is
enabled at the original three times. This supersedes the earlier schedule that
requested Desktop consent at 09:00 and waited until 09:01:42 for a response.
175 offline tests pass, one paid test is skipped; Ruff, compilation and diff
checks pass.

## Automatic stale-forward cleanup

The existing public-service `start` command now inspects a confirmed forwarding
conflict once, releases a proven unresponsive Wellness SSH session and reconnects.
The calendar recovery calls the same helper. Remote inspection runs over strict,
noninteractive SSH with a fifteen-second overall timeout; the helper is sent as
code on stdin and installs no remote daemon. Existing noninteractive sudo access
is required to verify listener ownership.

The guard applies only to the sole loopback TCP 18085 listener, owned by an sshd
session for the configured user. Two cloud-loopback HTTP probes must fail and
the session's SSH transport must persistently have unacknowledged queued data
with repeated retransmission timeouts. Other forwards, listening UNIX sockets,
child commands, foreign processes, other users and responsive services are
preserved. Recheck the process start time/socket ownership and signal through
Linux pidfd to prevent PID-reuse errors. Only SIGTERM is permitted. Unknown
ownership, unavailable inspection or insufficient evidence leaves the listener
intact with a safe failure result. Existing server keepalives remain enabled.

Startup announces the inspection; after successful release it allows one fresh
thirty-second readiness period, with no unlimited cleanup/retry loop. A healthy
cloud-loopback service behind broken public HTTPS points to Caddy/DNS/TLS rather
than authorizing SSH termination. The recovery script preserves that tunnel and
records this distinction. Caddy and other cloud ports remain unchanged.

Regression checks cover stale release, live/foreign session retention,
multi-forward/child/UID guards and PID-change refusal. Real cloud inspection
returns `kept/healthy` without signalling the existing session. Physical network
loss and production stale-session termination were not induced for verification.
[Linux TCP inspection fields](https://kernel.org/doc/html/v5.12/networking/proc_net_tcp.html)
define the queue and unrecovered retransmission-timeout evidence used here.

Verification on 2026-10-13: 140 offline backend tests pass, one paid test skipped,
Ruff passes. Recovery tests cover healthy/transient failures, stopped translation,
selective API/SSH signalling, missing managed jobs and safe failed-recovery output.
An actual healthy check confirms all four health flags and performs zero mutations;
no production service was deliberately interrupted for this verification. Native
launchd execution exits successfully; repeated start and stop/status/start pass,
with API/tunnel remaining healthy while only the monitor is stopped. Unit checks
verify the exact three calendar times and that stopping cannot remove other jobs.

## Reverse-forward port identity

OpenSSH `-R bind-address:remote-port:destination-host:destination-port` listens
on the cloud server and connects to the destination from the local Mac. Wellness
uses `-R 127.0.0.1:18085:127.0.0.1:18085`. The existing managed tunnel already owns
that listener; use `public-service.py status` instead of opening a duplicate.
`ExitOnForwardFailure=yes` rejects a duplicate port rather than replacing it.

### Stale SSH listener correction, 2026-10-14

The reported startup stall combined two failures: an unresponsive cloud SSH
session still owned the loopback 18085 listener, while the local readiness loop
silently retried thirty times (up to 180 seconds with five-second probe failures).
The stale cloud session was released during diagnosis; no unidentified remote
process was killed. Launchd then reconnected the managed tunnel.

Cloud `/etc/ssh/sshd_config` now ends with a marked Wellness liveness block:

```sshconfig
Match User ecs-user
    ClientAliveInterval 30
    ClientAliveCountMax 3
```

The server can release a client that stops answering after approximately ninety
seconds, freeing its forward ports. This applies to SSH connections for the
existing `ecs-user`; healthy idle clients answer the probes. Other users retain
their original policy. SSH authentication, forwarding permissions and all Caddy
site blocks are unchanged. This does not keep a sleeping/offline Mac available.
The original configuration is backed up, root-only, at
`/etc/ssh/sshd_config.wellness-20261014.bak`. A rollback should remove only the
marked block, validate with `sshd -t` and reload SSH, preserving later edits.

The full candidate syntax and effective user policies passed before installation.
SSH was reloaded, then only the managed Wellness tunnel was gracefully reconnected.
Actual startup recovered public health in 1.24 seconds without restarting the API.
Local API, cloud-loopback and public HTTPS health all passed; the native daily
monitor remained enabled. Verification: 155 offline tests pass, one paid test
skipped, Ruff/compilation/diff checks pass. Tests cover the previously failing
wall-clock budget, a real slowly delivered HTTP response, malformed/wrong-service
responses, safe forwarding failure, repeat start and interruption. No physical
network outage was injected to measure the server's ninety-second cleanup.

The separate `-R 127.0.0.1:18087:127.0.0.1:8000` mapping serves the cloud doctor
site, whose Caddy upstream is 18087, provided its local service listens on 8000.
It does not connect the health site to Wellness. Preserve both sites' identities.
Local H5 development automatically requests local port 18085; production
Android/iOS/WeChat packages request the fixed public HTTPS origin. The Mini
Program production project's actual login request was verified through this
public route, receiving the expected 401 for a nonexistent synthetic account.

## Delivery verification, 2026-10-12

- Public TLS health succeeds; cloud `ss` confirms loopback-only port 18085.
- Supervised stop/start, repeat start and deliberate SSH termination/reconnect
  pass. Other cloud Caddy site blocks were not edited.
- Public synthetic-account verification passes login, bootstrap, 179-document
  browsing, extracted-text preview, original download, consent, asynchronous
  saved chat, checked citations and expert-labelled history restoration.
- The real answer uses nihaixia 1.1.0, three retrieval queries and ten cited
  passages. One public RAG task completed in about 89 seconds. This is functional
  verification, not a 200-user public provider throughput measurement.
- 112 offline backend tests pass; the opt-in paid test remains skipped in the
  default suite. The public verification above separately called real providers.

Client builds and remaining device gates are recorded in the mobile repository's
`docs/qa/mobile-delivery-2026-10-12.md`.
