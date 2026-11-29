// Any port on localhost, so the client's dev server works whichever port Vite picks.
const LOCALHOST_ORIGIN = /^http:\/\/localhost:\d+$/;

/**
 * Turns the CORS_ORIGINS setting (comma-separated, e.g. "https://sololang.pages.dev") into the
 * list of origins the browser is allowed to call the API from. Localhost is always included, so
 * local development needs no setting.
 *
 * Each entry is reduced to its origin, so a pasted trailing slash or path does no harm. An entry
 * that is not a full URL (for example "sololang.pages.dev" with no https://) stops the server at
 * startup with a clear message, rather than silently blocking every request from the client.
 */
export function corsOrigins(setting: string | undefined): (string | RegExp)[] {
  const configured = (setting ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      try {
        return new URL(entry).origin;
      } catch {
        throw new Error(
          `CORS_ORIGINS has an entry that is not a full URL: "${entry}". ` +
            'Use the form https://app.example.com, separated by commas.',
        );
      }
    });

  return [LOCALHOST_ORIGIN, ...new Set(configured)];
}
