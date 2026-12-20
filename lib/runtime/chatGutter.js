/**
 * Measures the width #chat's scrollbar takes from its content (classic scrollbars; 0 for overlay or
 * hidden ones) into --wtm-chat-sbw on #chat, so Message backgrounds can leave the same space on the
 * left. Re-measured whenever the chat's content box changes size, which includes the scrollbar
 * appearing or going away.
 */
export function createChatGutter({ win, doc }) {
    const chat = doc.getElementById('chat');
    if (!chat) return { destroy() {} };
    let last = null;

    const measure = () => {
        const style = win.getComputedStyle(chat);
        const borders = parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
        const width = Math.max(0, chat.offsetWidth - chat.clientWidth - borders);
        if (width === last) return;
        last = width;
        chat.style.setProperty('--wtm-chat-sbw', `${width}px`);
    };
    const observer = new win.ResizeObserver(measure);
    observer.observe(chat);
    measure();

    return {
        destroy() {
            observer.disconnect();
            chat.style.removeProperty('--wtm-chat-sbw');
        },
    };
}
