/**
 * @file `advisorApiKey.ts`
 * @since 1.4.1
 */

/**
 * `LocalStorage` key the Anthropic API key is stored under.
 *
 * * Deliberately kept *out* of the dehydrated `ShowdexSettings` blob: that blob is designed to be copied & shared
 *   (it's how users hand each other their configs), & an API key riding along in a pasted settings string would be
 *   an easy way to leak it by accident.
 *
 * @since 1.4.1
 */
export const AdvisorApiKeyStorageKey = 'showdex-advisor-api-key';

/**
 * Reads the stored Anthropic API key.
 *
 * @since 1.4.1
 */
export const readAdvisorApiKey = (): string => {
  if (typeof localStorage === 'undefined') {
    return null;
  }

  try {
    return localStorage.getItem(AdvisorApiKeyStorageKey) || null;
  } catch {
    return null;
  }
};

/**
 * Stores the Anthropic API key, or clears it when `value` is empty.
 *
 * @since 1.4.1
 */
export const writeAdvisorApiKey = (
  value?: string,
): void => {
  if (typeof localStorage === 'undefined') {
    return;
  }

  try {
    if (!value?.trim()) {
      localStorage.removeItem(AdvisorApiKeyStorageKey);

      return;
    }

    localStorage.setItem(AdvisorApiKeyStorageKey, value.trim());
  } catch {
    // storage can be unavailable (private browsing, blocked site data) -- nothing useful to do here
  }
};
