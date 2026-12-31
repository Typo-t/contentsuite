export function getWorkspaceLink(workspaceId: string): string {
  const url = new URL(window.location.href);
  url.searchParams.set('workspace', workspaceId);
  return url.toString();
}

export function syncWorkspaceUrl(workspaceId: string): void {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get('workspace') === workspaceId) return;
    url.searchParams.set('workspace', workspaceId);
    window.history.replaceState(null, '', url.toString());
  } catch {
    // Ignore history restrictions
  }
}

export function readWorkspaceIdFromUrl(): string | null {
  try {
    return new URL(window.location.href).searchParams.get('workspace');
  } catch {
    return null;
  }
}
