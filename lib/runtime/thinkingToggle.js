import { thinkingLabel } from '../thinking.js';

const TOGGLE = 'wtm-think-toggle';
const CHEVRON = 'wtm-think-chevron';
const HAS = 'wtm-has-think';

/**
 * On a message with thinking, its model icon (core's `.timestamp-icon`) shows and hides the
 * thinking block, and core's "Thought for..." row is hidden by CSS, also while editing. Messages
 * without thinking, or with thinking but no model icon, keep core's behavior. Every write is skipped when nothing
 * changes, so the observer below never feeds itself.
 */
export function createThinkingToggle({ win, doc, chat }) {
    const controller = new AbortController();
    const signal = controller.signal;
    const pending = new Set();
    let frame = 0;

    const detailsOf = (mes) => mes.querySelector('.mes_reasoning_details');
    const hasThinking = (mes) => mes.classList.contains('reasoning') && Boolean(detailsOf(mes)?.querySelector('.mes_reasoning')?.textContent.trim());
    const setClass = (el, name, on) => { if (el.classList.contains(name) !== on) el.classList.toggle(name, on); };
    const setAttr = (el, name, value) => {
        if (value === null) { if (el.hasAttribute(name)) el.removeAttribute(name); }
        else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
    };
    // An injected <svg> shows its <title> child as the tooltip; an <img> (injection failed) its attribute.
    const readTip = (icon) => icon.querySelector?.(':scope > title')?.textContent ?? icon.getAttribute('title') ?? '';
    function writeTip(icon, text) {
        const title = icon.querySelector?.(':scope > title');
        if (title) { if (title.textContent !== text) title.textContent = text; }
        else setAttr(icon, 'title', text);
    }

    function clear(mes) {
        setClass(mes, HAS, false);
        mes.querySelector(`.${CHEVRON}`)?.remove();
        const icon = mes.querySelector(`.${TOGGLE}`);
        if (!icon) return;
        setClass(icon, TOGGLE, false);
        for (const attr of ['role', 'tabindex', 'aria-expanded', 'aria-label']) setAttr(icon, attr, null);
        if (icon.dataset.wtmTitle !== undefined) {
            writeTip(icon, icon.dataset.wtmTitle);
            delete icon.dataset.wtmTitle;
        }
    }

    function decorate(mes) {
        const icon = mes.querySelector('.ch_name .timestamp-icon');
        if (!icon || !hasThinking(mes)) {
            clear(mes);
            return;
        }
        // Core replaces the icon when a message is re-rendered; drop marks left on an old one.
        for (const old of mes.querySelectorAll(`.${TOGGLE}`)) if (old !== icon) old.classList.remove(TOGGLE);
        const details = detailsOf(mes);
        setClass(mes, HAS, true);
        if (icon.dataset.wtmTitle === undefined) icon.dataset.wtmTitle = readTip(icon);
        setClass(icon, TOGGLE, true);
        setAttr(icon, 'role', 'button');
        setAttr(icon, 'tabindex', '0');
        setAttr(icon, 'aria-expanded', String(details.open));
        const label = thinkingLabel({ open: details.open, duration: mes.querySelector('.mes_reasoning_header_title')?.textContent, model: icon.dataset.wtmTitle });
        setAttr(icon, 'aria-label', label);
        writeTip(icon, label);
        let chevron = mes.querySelector(`.${CHEVRON}`);
        if (!chevron) {
            chevron = doc.createElement('i');
            chevron.className = `${CHEVRON} fa-solid fa-chevron-down`;
            chevron.setAttribute('aria-hidden', 'true');
        }
        if (icon.nextElementSibling !== chevron) icon.after(chevron);
    }

    function flush() {
        frame = 0;
        for (const mes of pending) if (mes.isConnected) decorate(mes);
        pending.clear();
    }

    function queue(mes) {
        pending.add(mes);
        if (!frame) frame = win.requestAnimationFrame(flush);
    }

    function toggle(mes) {
        const details = detailsOf(mes);
        if (!details) return;
        details.open = !details.open;
        decorate(mes);
    }

    chat.addEventListener('click', (event) => {
        const hit = event.target.closest?.(`.${TOGGLE}, .${CHEVRON}`);
        const mes = hit?.closest(`.mes.${HAS}`);
        if (!mes) return;
        event.preventDefault();
        event.stopPropagation();
        toggle(mes);
    }, { capture: true, signal });
    chat.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        const icon = event.target.closest?.(`.${TOGGLE}`);
        if (!icon) return;
        event.preventDefault();
        toggle(icon.closest('.mes'));
    }, { signal });
    // Core opens and closes the block too (streaming, "collapse all", auto-expand).
    chat.addEventListener('toggle', (event) => {
        const mes = event.target.closest?.('.mes');
        if (mes) queue(mes);
    }, { capture: true, signal });

    const observer = new win.MutationObserver((mutations) => {
        for (const m of mutations) {
            const node = m.target.nodeType === 1 ? m.target : m.target.parentElement;
            const mes = node?.closest('.mes');
            if (mes) queue(mes);
            for (const added of m.addedNodes) {
                if (added.nodeType !== 1) continue;
                if (added.matches('.mes')) queue(added);
                else for (const inner of added.querySelectorAll('.mes')) queue(inner);
            }
        }
    });
    observer.observe(chat, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] });
    for (const mes of chat.querySelectorAll('.mes')) decorate(mes);

    return {
        destroy() {
            controller.abort();
            observer.disconnect();
            if (frame) win.cancelAnimationFrame(frame);
            pending.clear();
            for (const mes of chat.querySelectorAll('.mes')) clear(mes);
        },
    };
}
