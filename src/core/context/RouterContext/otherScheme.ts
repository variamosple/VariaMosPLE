/**
 * An address with a scheme other than http(s): "javascript:", "data:",
 * "mailto:"... The addresses of the menu come from the admin, and
 * isAbsoluteUrl of variamos-components knows http(s) only: without this
 * check, another scheme would be routed as a page. Same rule as the admin.
 */
const OTHER_SCHEME = /^(?!https?:)[a-z][a-z\d+.-]*:/i;

export const hasOtherScheme = (url: string): boolean =>
  OTHER_SCHEME.test(url.trim());
