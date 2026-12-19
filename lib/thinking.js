/** Tooltip and accessible name of a model icon that shows or hides its message's thinking. */
export function thinkingLabel({ open, duration, model }) {
    const time = (duration ?? '').trim();
    const action = open ? 'Hide thinking' : time ? `Show thinking (${time})` : 'Show thinking';
    const who = (model ?? '').trim();
    return who ? `${action}. ${who}` : action;
}
