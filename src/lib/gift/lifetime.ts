/**
 * How long a gift can be opened for: an hour, for everybody.
 *
 * Counted from the moment it is made and by the server alone. When it ends is
 * written in the gift as it is made, so that nothing afterwards moves it: not
 * opening the link, not refreshing it, not what the recipient's own clock says,
 * and not a change to this number, which is only for gifts still to come.
 */
export const LIFETIME_MINUTES = 60;
