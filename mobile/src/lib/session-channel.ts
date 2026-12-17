// Platform-independent. The web client imports the same code as the Android app.
type SessionClient = {
  auth: { getSession(): Promise<{ data: { session: { access_token: string } | null }; error: unknown }> };
  realtime: { setAuth(token: string): Promise<void> };
};

// subscribe() snapshots the current token in the join payload. On a restored
// session the first join can otherwise succeed as anon and deliver no rows.
export function subscribeWithSession(client: SessionClient, subscribe: () => () => void) {
  let disposed = false;
  let disconnect: (() => void) | undefined;
  async function join() {
    const { data, error } = await client.auth.getSession();
    if (disposed || error || !data.session?.access_token) return;
    await client.realtime.setAuth(data.session.access_token);
    if (!disposed) disconnect = subscribe();
  }
  // If session restoration fails, leave the normal authenticated query in control.
  void join().catch(() => {});
  return () => {
    disposed = true;
    disconnect?.();
    disconnect = undefined;
  };
}
