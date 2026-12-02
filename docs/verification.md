# Verified migration baseline — 2026-12-02

- Client3.0.45/build265; H5,WeChat and App resource builds succeed.
- WeChat154scripts parse as ES2018; main1379655bytes,garden983290bytes,
  packaged media199661bytes/26files. The existing thresholds are unchanged.
-794existing Node checks pass,0failures/0skips.
-578backend checks pass/1explicit live-provider skip; default run uses disposable
  data and excludes the workstation's inherited proxy settings.
-205garden/video/update Python checks pass.
- Android/iOS native SOURCE+web-resource staging succeeds with the existing
  matching external SDKs. No signed native binary,phone test or public release.
-393business/resource files match imported bytes exactly; all selected original
  source files and all three original repositories' Git refs remain unchanged.
- No production databases,service registrations,caches or credentials copied
  or changed. High-confidence private-key/API-key patterns are absent.

Verification reuses installed third-party compiler/Python dependencies without
copying them; clone setup is documented in build.md. Old source is never used
as a business-code import by the new project. Generated builds and temporary
dependency links are removed from the prepared delivery after verification.

The earlier failed setup attempts were portability/environment issues: missing
standard preview aliases,one historical3.0.30test output path,and an inherited
SOCKS proxy without socksio. Only new tooling/tests were adjusted; the successful
runs above retain original product assertions.

The separate development origin15173was verified with API18185/video18186
configuration and stopped. The final production H5 build contains no new
development endpoint. All three client builds and794Node checks passed again
after the DEV-only HTML bootstrap. The updated distribution-service defaults
passed their5existing checks. No original service was reconfigured.
