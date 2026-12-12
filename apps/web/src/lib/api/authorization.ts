export function notifyWorkspaceAuthExpired(response: Response): void {
  if (response.status === 401 && typeof window !== "undefined") {
    window.dispatchEvent(new Event("ams:workspace-auth-expired"));
  }
}
