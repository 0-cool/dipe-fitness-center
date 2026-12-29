import "server-only";

/**
 * The code asked for when making the first account. On the real site it must be
 * set as ADMIN_SETUP_CODE; on your own computer there is nobody to keep out.
 * null means no code is needed.
 */
export const setupCode = () => process.env.ADMIN_SETUP_CODE || (process.env.NODE_ENV === "production" ? "" : null);
