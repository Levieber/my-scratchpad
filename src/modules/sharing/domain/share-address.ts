/**
 * Where a link has its secret, which its owner chooses: `private` after `#`, which no server is
 * sent, or `standard` in the path, so chat apps can show a preview and hosts may log it.
 */
export const SHARE_ADDRESSES = ["private", "standard"] as const;
export type ShareAddress = (typeof SHARE_ADDRESSES)[number];
