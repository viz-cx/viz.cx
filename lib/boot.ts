// Next keeps serving 500s after register() throws. Exiting instead lets Docker's
// restart policy retry until Postgres is reachable (e.g. after a host reboot).
export function exitOnBootFailure(e: unknown): never {
  console.error('boot failed; exiting so the container restarts', e)
  process.exit(1)
}
