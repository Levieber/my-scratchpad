/** A size as a person reads it, never as nothing. */
export const formatBytes = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1).replace(".0", "")} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
