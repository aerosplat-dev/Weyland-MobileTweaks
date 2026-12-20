/**
 * Core shows a slash command's progress (run from the message box, as Quick Reply scripts are) as the
 * text box's own top border, sized by --prog and hidden again by --progDone, both set inline on
 * #send_textarea. This copies them onto the whole input panel (#send_form) as --wtm-prog (a 0 to 1
 * scale) and --wtm-prog-done, where style.css draws one straight bar along the panel's top edge. Core
 * turns transitions off on the text box while it resets the bar; .wtm-prog-reset does the same here.
 */
export function createScriptProgress({ win, doc }) {
    const textarea = doc.getElementById('send_textarea');
    const form = doc.getElementById('send_form');
    if (!textarea || !form) return { destroy() {} };

    const sync = () => {
        const style = textarea.style;
        const percent = parseFloat(style.getPropertyValue('--prog')) || 0;
        form.style.setProperty('--wtm-prog', String(Math.min(1, Math.max(0, percent / 100))));
        form.style.setProperty('--wtm-prog-done', style.getPropertyValue('--progDone').trim() || '0');
        form.classList.toggle('wtm-prog-reset', style.transition === 'none');
    };
    const observer = new win.MutationObserver(sync);
    observer.observe(textarea, { attributes: true, attributeFilter: ['style'] });
    sync();

    return {
        destroy() {
            observer.disconnect();
            form.style.removeProperty('--wtm-prog');
            form.style.removeProperty('--wtm-prog-done');
            form.classList.remove('wtm-prog-reset');
        },
    };
}
