// The desktop UI and the inventory service must agree on which grants
// require a deliberate, per-project choice, even with the broadest preset.
export const requiresOptIn = key => key.startsWith('backups:') || key.startsWith('release_reviews:');
