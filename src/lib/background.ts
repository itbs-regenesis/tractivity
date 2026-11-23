/**
 * A request the page makes by itself (a poll, the sync of the offline queue) carries this header, so
 * the server does not count it as the person being active and the session can still run out when
 * nobody touches the screen (R3.4). Anything without it is treated as the person's own action.
 */
export const BACKGROUND_HEADER = 'x-tractivity-background';
