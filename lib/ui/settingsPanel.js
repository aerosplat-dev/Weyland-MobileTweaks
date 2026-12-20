import { FEATURES, DISPLAY_NAME } from '../settings.js';

function el(doc, tag, className, text) {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

/** The element a feature's own controls go after (right under its switch), or null without the panel. */
export function featureSwitchLabel(doc, key) {
    return doc.querySelector(`#wtm-settings label[for="wtm-feature-${key}"]`);
}

/**
 * Inline drawer in #extensions_settings2 with one switch per feature.
 * @returns {HTMLElement|null} the drawer, or null if the host panel is missing
 */
export function mountSettingsPanel({ doc, settings, onToggle }) {
    const host = doc.getElementById('extensions_settings2');
    if (!host) return null;
    doc.getElementById('wtm-settings')?.remove();

    const root = el(doc, 'div', 'wtm-settings');
    root.id = 'wtm-settings';
    const drawer = el(doc, 'div', 'inline-drawer');
    const header = el(doc, 'div', 'inline-drawer-toggle inline-drawer-header');
    header.append(el(doc, 'b', '', DISPLAY_NAME), el(doc, 'div', 'inline-drawer-icon fa-solid fa-circle-chevron-down down'));
    const content = el(doc, 'div', 'inline-drawer-content');

    for (const f of FEATURES) {
        const label = el(doc, 'label', 'checkbox_label');
        label.htmlFor = `wtm-feature-${f.key}`;
        const box = el(doc, 'input');
        box.type = 'checkbox';
        box.id = `wtm-feature-${f.key}`;
        box.checked = Boolean(settings.features[f.key]);
        box.addEventListener('change', () => onToggle(f.key, box.checked));
        label.append(box, el(doc, 'span', '', f.label));
        content.append(label);
    }

    drawer.append(header, content);
    root.append(drawer);
    host.append(root);
    return root;
}
