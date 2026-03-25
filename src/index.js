import './index.css';

const NOTE_DIRECTORY_TOOL_VERSION = typeof __NOTE_DIRECTORY_BUILD_VERSION__ !== 'undefined'
  ? __NOTE_DIRECTORY_BUILD_VERSION__
  : 'dev';

const TOOLBOX_TITLE = '目录';
const EYEBROW_LABEL = '笔记目录';
const REFRESH_LABEL = '刷新';
const OPEN_SELF_LABEL = '打开当前笔记';
const LOADING_MESSAGE = '正在加载目录...';
const EMPTY_MESSAGE = '当前笔记下暂无子级笔记。';
const MISSING_MESSAGE = '未找到当前笔记对应的目录节点。';
const ERROR_MESSAGE = '目录加载失败';

function normalizeTreeResponse(response) {
  if (response && Array.isArray(response.tree)) return response.tree;
  if (Array.isArray(response)) return response;
  return [];
}

function normalizeNode(node) {
  if (!node || typeof node !== 'object') return null;
  const id = Number(node.id);
  if (!Number.isFinite(id) || id <= 0) return null;
  return {
    id,
    title: typeof node.title === 'string' && node.title.trim() ? node.title.trim() : `笔记 #${id}`,
    children: Array.isArray(node.children) ? node.children.map(normalizeNode).filter(Boolean) : []
  };
}

function findSubtree(nodes, noteId) {
  const list = Array.isArray(nodes) ? nodes : [];
  for (let index = 0; index < list.length; index += 1) {
    const normalized = normalizeNode(list[index]);
    if (!normalized) continue;
    if (normalized.id === noteId) return normalized;
    const found = findSubtree(normalized.children, noteId);
    if (found) return found;
  }
  return null;
}

class NoteDirectoryTool {
  static get toolbox() {
    return {
      title: TOOLBOX_TITLE,
      icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5 7.5H19" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M5 12H14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M5 16.5H11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="17.5" cy="16.5" r="1.5" fill="currentColor"/></svg>'
    };
  }

  static get isReadOnlySupported() {
    return true;
  }

  static get sanitize() {
    return {
      noteId: false,
      noteTitle: {}
    };
  }

  constructor({ data, config, readOnly }) {
    const source = data && typeof data === 'object' ? data : {};
    this.config = config || {};
    this.readOnly = !!readOnly;
    this.data = {
      noteId: Number.isFinite(Number(source.noteId)) ? Number(source.noteId) : null,
      noteTitle: typeof source.noteTitle === 'string' ? source.noteTitle : ''
    };

    this.wrapper = null;
    this.titleEl = null;
    this.statusEl = null;
    this.bodyEl = null;
    this.refreshBtnEl = null;
    this.currentRuntimeNoteId = this.data.noteId;
    this.currentRuntimeTitle = this.data.noteTitle || '';
  }

  render() {
    this.wrapper = document.createElement('div');
    this.wrapper.className = 'cdx-note-directory';
    this.wrapper.innerHTML = `
      <div class="cdx-note-directory__top">
        <div class="cdx-note-directory__meta">
          <div class="cdx-note-directory__eyebrow">${EYEBROW_LABEL}</div>
          <div class="cdx-note-directory__title"></div>
        </div>
        <div class="cdx-note-directory__actions">
          <button type="button" class="cdx-note-directory__button" data-role="refresh">${REFRESH_LABEL}</button>
        </div>
      </div>
      <div class="cdx-note-directory__status"></div>
      <div class="cdx-note-directory__body">
        <div class="cdx-note-directory__empty">${LOADING_MESSAGE}</div>
      </div>
    `;

    this.titleEl = this.wrapper.querySelector('.cdx-note-directory__title');
    this.statusEl = this.wrapper.querySelector('.cdx-note-directory__status');
    this.bodyEl = this.wrapper.querySelector('.cdx-note-directory__body');
    this.refreshBtnEl = this.wrapper.querySelector('[data-role="refresh"]');

    this.refreshBtnEl.addEventListener('click', () => {
      this.loadDirectory({ silent: false });
    });

    this.updateHeader();
    this.loadDirectory({ silent: true });

    return this.wrapper;
  }

  getEffectiveNoteId() {
    const savedId = Number(this.data.noteId);
    if (Number.isFinite(savedId) && savedId > 0) {
      this.currentRuntimeNoteId = savedId;
      return savedId;
    }

    const runtimeId = typeof this.config.getCurrentNoteId === 'function'
      ? Number(this.config.getCurrentNoteId())
      : null;
    if (Number.isFinite(runtimeId) && runtimeId > 0) {
      this.currentRuntimeNoteId = runtimeId;
      return runtimeId;
    }

    return null;
  }

  getEffectiveTitle() {
    const savedTitle = String(this.data.noteTitle || '').trim();
    if (savedTitle) {
      this.currentRuntimeTitle = savedTitle;
      return savedTitle;
    }

    const runtimeTitle = typeof this.config.getCurrentNoteTitle === 'function'
      ? String(this.config.getCurrentNoteTitle() || '').trim()
      : '';
    if (runtimeTitle) {
      this.currentRuntimeTitle = runtimeTitle;
      return runtimeTitle;
    }

    const noteId = this.getEffectiveNoteId();
    return Number.isFinite(noteId) && noteId > 0 ? `笔记 #${noteId}` : '当前笔记';
  }

  updateHeader() {
    if (this.titleEl) this.titleEl.textContent = this.getEffectiveTitle();
  }

  async loadDirectory(options = {}) {
    const opts = options || {};
    const noteId = this.getEffectiveNoteId();
    this.updateHeader();

    if (!Number.isFinite(noteId) || noteId <= 0) {
      this.setStatus(MISSING_MESSAGE, true, !opts.silent);
      this.renderEmpty(MISSING_MESSAGE);
      return false;
    }

    this.setStatus(LOADING_MESSAGE, false, false);
    this.renderEmpty(LOADING_MESSAGE);

    try {
      const tree = await this.fetchTree();
      const subtree = findSubtree(tree, noteId);
      if (!subtree) {
        this.setStatus(MISSING_MESSAGE, true, !opts.silent);
        this.renderEmpty(MISSING_MESSAGE);
        return false;
      }

      this.currentRuntimeTitle = subtree.title || this.getEffectiveTitle();
      this.updateHeader();
      this.renderTree(subtree);
      this.setStatus('', false, false);
      return true;
    } catch (error) {
      const message = error && error.message ? error.message : ERROR_MESSAGE;
      this.setStatus(message, true, !opts.silent);
      this.renderEmpty(message);
      return false;
    }
  }

  async fetchTree() {
    if (typeof this.config.fetchNotesTree !== 'function') {
      throw new Error('fetchNotesTree is not configured');
    }
    const response = await this.config.fetchNotesTree();
    return normalizeTreeResponse(response);
  }

  renderTree(rootNode) {
    if (!this.bodyEl) return;
    this.bodyEl.innerHTML = '';
    const list = document.createElement('ul');
    list.className = 'cdx-note-directory__tree';
    list.appendChild(this.renderNode(rootNode, 0));
    this.bodyEl.appendChild(list);
  }

  renderNode(node, depth) {
    const item = document.createElement('li');
    item.className = 'cdx-note-directory__item';

    const row = document.createElement('div');
    row.className = 'cdx-note-directory__row';

    const depthEl = document.createElement('div');
    depthEl.className = 'cdx-note-directory__depth';
    depthEl.textContent = depth === 0 ? '•' : '└';

    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'cdx-note-directory__link';
    if (depth === 0) link.classList.add('is-current');
    link.textContent = node.title;
    link.addEventListener('click', async () => {
      await this.openNote(node.id);
    });

    row.appendChild(depthEl);
    row.appendChild(link);
    item.appendChild(row);

    if (Array.isArray(node.children) && node.children.length) {
      const childList = document.createElement('ul');
      childList.className = 'cdx-note-directory__children';
      node.children.forEach((child) => {
        childList.appendChild(this.renderNode(child, depth + 1));
      });
      item.appendChild(childList);
    } else if (depth === 0) {
      const empty = document.createElement('div');
      empty.className = 'cdx-note-directory__empty';
      empty.textContent = EMPTY_MESSAGE;
      item.appendChild(empty);
    }

    return item;
  }

  renderEmpty(message) {
    if (!this.bodyEl) return;
    this.bodyEl.innerHTML = `<div class="cdx-note-directory__empty">${message || EMPTY_MESSAGE}</div>`;
  }

  setStatus(message, isError, shouldToast) {
    if (this.statusEl) {
      this.statusEl.textContent = message || '';
      this.statusEl.classList.toggle('is-error', !!(message && isError));
    }
    if (shouldToast && message && isError && typeof this.config.showMessage === 'function') {
      this.config.showMessage(message, 'warning');
    }
  }

  async openNote(noteId) {
    if (typeof this.config.openNoteById === 'function') {
      await this.config.openNoteById(noteId);
    }
  }

  applyReadOnly(readOnly) {
    this.readOnly = !!readOnly;
  }

  save() {
    const noteId = this.getEffectiveNoteId();
    const noteTitle = this.getEffectiveTitle();
    this.data.noteId = Number.isFinite(noteId) && noteId > 0 ? noteId : null;
    this.data.noteTitle = noteTitle || '';
    return {
      noteId: this.data.noteId,
      noteTitle: this.data.noteTitle
    };
  }
}

if (typeof window !== 'undefined') {
  try {
    console.info('[QNotes][NoteDirectoryTool] loaded version', NOTE_DIRECTORY_TOOL_VERSION);
  } catch (_) {}
  window.NoteDirectoryTool = NoteDirectoryTool;
}

export default NoteDirectoryTool;
