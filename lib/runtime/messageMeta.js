/**
 * Shows each message's number and token count in a small pill just left of the name, inside the
 * message. Core's own number and token elements stay where they are (hidden by CSS); the pill copies
 * their text and follows every change core makes to it (renumbering, token counting).
 */
const BADGE = 'wtm-mes-meta';

export function createMessageMeta({ win, doc, chat }) {
    const pending = new Set();
    let frame = 0;

    function sync(mes) {
        const name = mes.querySelector('.ch_name .name_text');
        if (!name) return;
        let badge = name.parentElement.querySelector(`:scope > .${BADGE}`);
        if (!badge) {
            badge = doc.createElement('div');
            badge.className = BADGE;
            const id = doc.createElement('span');
            id.className = 'wtm-mes-id';
            const tokens = doc.createElement('span');
            tokens.className = 'wtm-mes-tokens';
            badge.append(id, tokens);
        }
        if (badge.nextElementSibling !== name) name.before(badge);
        const copy = (selector, target) => {
            const text = mes.querySelector(`.mesAvatarWrapper ${selector}`)?.textContent.trim() ?? '';
            const span = badge.querySelector(target);
            if (span.textContent !== text) span.textContent = text;
        };
        copy('.mesIDDisplay', '.wtm-mes-id');
        copy('.tokenCounterDisplay', '.wtm-mes-tokens');
    }

    function flush() {
        frame = 0;
        for (const mes of pending) if (mes.isConnected) sync(mes);
        pending.clear();
    }

    function queue(mes) {
        pending.add(mes);
        if (!frame) frame = win.requestAnimationFrame(flush);
    }

    const observer = new win.MutationObserver((mutations) => {
        for (const m of mutations) {
            const node = m.target.nodeType === 1 ? m.target : m.target.parentElement;
            if (!node || node.closest(`.${BADGE}`)) continue;
            const mes = node.closest('.mes');
            if (mes) queue(mes);
            for (const added of m.addedNodes) {
                if (added.nodeType !== 1) continue;
                if (added.matches('.mes')) queue(added);
                else for (const inner of added.querySelectorAll('.mes')) queue(inner);
            }
        }
    });
    observer.observe(chat, { childList: true, subtree: true, characterData: true });
    for (const mes of chat.querySelectorAll('.mes')) sync(mes);

    return {
        destroy() {
            observer.disconnect();
            if (frame) win.cancelAnimationFrame(frame);
            pending.clear();
            for (const badge of chat.querySelectorAll(`.${BADGE}`)) badge.remove();
        },
    };
}
