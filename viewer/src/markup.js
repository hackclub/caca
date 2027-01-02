// The viewer's parts, which viewer.js finds by their data attributes. `app`
// gives the words that depend on the program (see programs.js).

const safe = (text) => String(text ?? '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const tool = (attributes, title, words) => `<button type="button" class="cad-tool" ${attributes} title="${title}" hidden>${words}</button>`;
const menu = (name, title, words) => `
            <span class="cad-tool-menu" data-cad-scene hidden>
                <button type="button" class="cad-tool" data-cad-menu-button aria-haspopup="menu" aria-expanded="false" title="${title}">${words}</button>
                <span class="cad-menu" data-cad-${name}-menu role="menu" hidden></span>
            </span>`;
const panel = (name, label, className = 'cad-analysis') => `<div class="cad-dialog ${className}" data-cad-${name}-panel role="dialog" aria-label="${label}" hidden></div>`;

export const markup = ({ pane = 'Browser', up = 'Which axis points up', timeline = 'Timeline' }) => `
<div class="cad">
    <div class="cad-stage" data-cad-stage>
        <aside class="cad-browser" aria-label="${safe(pane)}">
            <details open>
                <summary class="cad-pane-title">${safe(pane)}</summary>
                <div class="cad-browser-body" data-cad-tree></div>
            </details>
        </aside>
        <div class="cad-status" data-cad-status><p class="cad-status-text" role="status"></p></div>
        <div class="cad-panels">
            <div class="cad-dialog" data-cad-dialog role="dialog" aria-label="Feature" hidden></div>
            ${panel('measure', 'Measure', 'cad-measure')}
            ${panel('gaps', 'Tolerances', 'cad-measure')}
            ${panel('section', 'Section analysis')}
            ${panel('overhang', 'Overhangs')}
            ${panel('explode', 'Exploded view')}
        </div>
        <p class="cad-step-note" data-cad-step-note role="status" hidden></p>
        <div class="cad-tools" data-cad-tools>
            ${tool('data-cad-mode="translate" aria-pressed="true"', 'Drag the arrows to move', 'Move')}
            ${tool('data-cad-mode="rotate" aria-pressed="false"', 'Drag the rings to rotate', 'Rotate')}
            ${tool('data-cad-isolate aria-pressed="false" aria-keyshortcuts="I"', 'Show only the selection (I)', 'Isolate')}
            ${tool('data-cad-reset', 'Put everything back where it was', 'Reset')}
            ${tool('data-cad-scene data-cad-fit', 'Fit the model, or what is selected, to the view (F)', 'Fit')}
            ${tool('data-cad-scene data-cad-projection', 'Orthographic or perspective', 'Orthographic')}
            ${tool('data-cad-scene data-cad-up', safe(up), 'Z up')}
            ${menu('display', 'How the model is drawn', 'Display')}
            ${menu('export', 'Save the selected, or all that is shown, as another kind of file', 'Export')}
            ${menu('inspect', 'Tolerances, section, overhangs and exploded', 'Inspect')}
            <button type="button" class="cad-tool" data-cad-full aria-pressed="false" title="Fill the window (Shift+F)">Full page</button>
        </div>
    </div>
    <div class="cad-timeline" data-cad-timeline aria-label="${safe(timeline)}">
        <div class="cad-steps" data-cad-steps></div>
        <p class="cad-step-label" data-cad-step hidden></p>
    </div>
</div>`;
